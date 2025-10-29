/** @odoo-module **/

import { Component, onWillStart, useState } from "@odoo/owl";
import { registry } from "@web/core/registry";
import { useService } from "@web/core/utils/hooks";
import { _t } from "@web/core/l10n/translation";
import { deserializeDateTime } from "@web/core/l10n/dates";

const { DateTime, Duration } = luxon;

export class ActivityWatchTimesheet extends Component {
    setup() {
        this.orm = useService("orm");
        this.notification = useService("notification");
        this.state = useState({
            loading: true,
            grouped: {},
            selected: null,
        });

        onWillStart(async () => {
            await this.loadData();
            this.state.loading = false;
        });
    }

    extractBrowserWatcherActivityName(event) {
        const url = event.data.url;
        // only for test, this should be a config, and the user can adapt it to his need
        if (/^https?:\/\/(localhost|github\.com)/.test(url)) {
            event.name = "Coding (browser)";
            return true;
        }
        // in the config, we should have a sequence field, because order is important
        // like the example of overlap in calendar and planning apps
        // project and task in odoo url
        let match = url.match(/^https:\/\/www\.odoo\.com\/odoo\/project\/(\d+)\/tasks\/(\d+)$/);
        if (match) {
            event.name = "Woring on project"; // should come from config
            event.project_id = match[1];
            event.task_id = match[2];
        }

        // only project in odoo url
        match = url.match(/^https:\/\/www\.odoo\.com\/odoo\/project\/(\d+)$/);
        if (match) {
            event.project_id = match[1];
            return true;
        }

        if (url.includes("meet.google")) {
            event.name = "on a meeting";
            return true;
        }

        // Reading or composing email
        if (url.startsWith("https://mail.google.com")) {
            if (/#inbox/.test(url)) {
                event.name = "Reading Emails";
                return true;
            } else if (/compose=/.test(url)) {
                event.name = "composing email";
                return true;
            }
        }

        return false;
    }

    async getWatchers(baseUrl) {
        // get all available buckets
        const buckets = await fetch(`${baseUrl}/api/0/buckets/`).then((response) => response.json());

        // we will focus on:
        // - vsCode watcher
        // - window watcher (browser + computer) giving the app and the tab title
        // - browser extension watcher (giving the url which is not returned by the previous watcher)
        return Object.keys(buckets)
            .filter(key => ["aw-watcher-vscode", "aw-watcher-window", "aw-client-web"].includes(buckets[key].client))
            .map(key => buckets[key])
    }

    async loadAwEvents(baseUrl, watchers, start, end) {
        try {
            const requests = [];
            for (const watcher of watchers) {
                requests.push(fetch(`${baseUrl}/api/0/buckets/${watcher["id"]}/events?start=${start}&end=${end}`));
            }

            const responses = await Promise.all(requests);
            const failed = [];
            const res = {};

            for (let index = 0 ; index < requests.length ; index++) {
                if (responses[index].ok) {
                    // assuming that you have one watcher per client for the poc (one browser extension, no 2 browsers opened with the extension)
                    const events = await Promise.resolve(responses[index].json());
                    const formatedEvents = [];
                    for (let event of events) {
                        if (watchers[index].client === "aw-watcher-vscode") {
                            event.name = "Programming In VS Code"; // should be done in config
                        } else if (watchers[index].client === "aw-client-web") {
                            const name = this.extractBrowserWatcherActivityName(event);
                            if (name === false) {
                                // skip event
                                continue;
                            }
                        }

                        if (event.duration === 0) {
                            continue;
                        }
                        event.start = DateTime.fromISO(event.timestamp);
                        event.stop = event.start.plus(Duration.fromObject({ seconds: event.duration }));
                        formatedEvents.push(event);
                    }

                    if (formatedEvents.length > 0) {
                        res[watchers[index].client] = formatedEvents;
                    }
                } else {
                    failed.push(ids[index]);
                }
            }

            if (res.length === 0) {
                if (failed.length === 0) {
                    return {};
                }

                this.notification.add(_t("All watchers failed to return data, please try again or check they're running well on Activity watch via %(url)s", {
                    url: baseUrl,
                }), {
                    type: "danger",
                });
                return {};
            }

            if (failed.length > 0) {
                this.notification.add(_t("Some watchers failed to return data (%(watchers)s), please try again or check they're running well on Activity watch via %(url)s", {
                    watchers: failed.join(", "),
                    url: baseUrl,
                }), {
                    type: "warning",
                });
            }
            return res;
        } catch(errors) {
            this.notification.add(_t("Something went wrong getting data from Activity Watch, make sure to start the server with the right cors origins E.G ./aw-server --cors-origins http://localhost:8069"), { type: "danger" });
            return {};
        }
    }

    async loadData() {
        this.state.loading = true;

        // not for nesting, start => activitywatch/aw-server$ ./aw-server --cors-origins http://localhost:8069
        const baseUrl = "http://localhost:5600";
        const todayStart = new Date(new Date().setHours(0, 0, 0, 0))
        const todayEnd = new Date(new Date().setHours(23, 59, 59, 999))

        const watchers = await this.getWatchers(baseUrl);
        const events = await this.loadAwEvents(baseUrl, watchers, todayStart.toISOString(), todayEnd.toISOString());
        if (events.length === 0) {
            return;
        }

        // we get planning slot and calendar events from odoo
        // (intervals where the user should be doing a slot for a project or on a calendar event for a customer ..)
        // then we get watchers with priority:
        // 1- vsCodeWatcher (or any other IDE extension, VSCODE for the POC as an example)
        // both browser and vsCodeWatcher get the info of the vsCode => info duplicated, so i decided to get it from the ide watcher as
        // it's better (only returining active moment on vsCode, not only opeining it even if no using)
        // 2- browser watcher for some key events
        // 2- a- odoo project app (which project / task from url))
        // 2- b- google meet (as an example, more generic most used meet tools
        // 3- reading and composing emails
        // 4- chatting on discord
        // 5- other events like google slides, ..

        // algo:
        // we're assuming that events for each watcher can't overlap and sorted (i can't use vsCode 2 times at the same moment)
        // => all events coming from EACH Activity Watch are sorted and don't overlap
        // planning slot (can technically overlap, but it doesn't make sens to work on 2 slots at the same time for our base case, businees analyst / ps tech)
        // BUT we still keep the info and we can treat it later by merging ranges
        // calendar events ranges can't overlap (i can't be in 2 places at the same time)

        // this way, we can construct our ranges
        // 1- ranges = []
        // 2- fill ranges with first (in terme of priority) non empty range (planning or events probably)
        // 3- we're assuming that they're sorted non overlapping
        // --------  --------   ---------- ---------
        // 4- iterate ranges list one by one, and append the intersection with gaps from ranges

        // ranges                           =  gap before |-------| gap 1 |-----------| gap 2 |-------------| gap after
        // list                             =      -------------------   -------            --------------------------
        // intersection to append to ranges =      -------        ----   -                  ---              ---------

        // once the final ranges is ready
        // if the range contains project AND/OR task info, everything coming after belongs to that context

        let ranges = await this.orm.call("account.analytic.line", "get_events", [[]]);
        for (let range of ranges) {
            range['start'] = deserializeDateTime(range['start'])
            range['stop'] = deserializeDateTime(range['stop'])
        }

        ranges = this.merge(ranges, events["aw-watcher-vscode"]);
        ranges = this.merge(ranges, events["aw-client-web"]);

        let prevProjectId = false;
        let prevTaskId = false;

        for (let range of ranges) {
            if (range.project_id || range.task_id) {
                prevProjectId = range.project_id;
                prevTaskId = range.task_id;
            }
            const duration = (range.stop - range.start) / 1000;
            const project = `${prevProjectId}_${prevTaskId}`;
            if (!(project in this.state.grouped)) {
                this.state.grouped[project] = {};
            }

            if (range.name in this.state.grouped[project]) {
                this.state.grouped[project][range.name] += duration;
            } else {
                this.state.grouped[project][range.name] = duration;
            }
        }

        this.state.loading = false;
    }

    merge(ranges, intervalsToInclude) {
        if (intervalsToInclude?.length === 0) return ranges;
        if (ranges.length === 0) return intervalsToInclude;
        const gaps = [];

        // gap before first range
        if (intervalsToInclude[0].start < ranges[0].start) {
            gaps.push([intervalsToInclude[0].start, ranges[0].start]);
        }

        // gaps between ranges
        for (let i = 0; i < ranges.length - 1; i++) {
            if (ranges[i].stop < ranges[i + 1].start) {
                gaps.push([ranges[i].stop, ranges[i + 1].start]);
            }
        }

        // gap after last range
        if (intervalsToInclude[intervalsToInclude.length - 1].stop > ranges[ranges.length - 1].stop) {
            gaps.push([ranges[ranges.length - 1].stop, intervalsToInclude[intervalsToInclude.length - 1].stop]);
        }

        const res = [...ranges];
        let j = 0;

        for (const gap of gaps) {
            // advance if intervalsToInclude[j] ends before the gap
            while (j < intervalsToInclude.length && intervalsToInclude[j].stop <= gap[0]) {
                j++;
            }

            if (j === intervalsToInclude.length) break;

            // skip if interval starts after the gap
            if (intervalsToInclude[j].start >= gap[1]) continue;

            // intersect interval with gap
            const interval = { ...intervalsToInclude[j] };
            interval.start = Math.max(gap[0], interval.start);
            interval.stop = Math.min(gap[1], interval.stop);

            res.push(interval);
        }

        // sort by start
        res.sort((a, b) => a.start - b.start);

        return res;
    }

    parseId(id) {
        return id != null ? Number.parseInt(id) : false
    }

    onTake(groupKey, title) {
        const [projectStr, taskStr] = groupKey.split("_");
        const project_id = projectStr !== "false" ? parseInt(projectStr) : false;
        const task_id = taskStr !== "false" ? parseInt(taskStr) : false;
        const duration = this.state.grouped[groupKey][title]; // seconds

        this.state.selected = {
            project_id,
            task_id,
            description: title,
            duration,
        };
    }

    async createTimesheet(ev) {
        ev.preventDefault();
        const form = ev.target;
        const vals = {
            name: form.description.value,
            project_id: parseInt(form.project_id.value),
            task_id: parseInt(form.task_id.value) || false,
            unit_amount: parseFloat(form.unit_amount.value),
        };
        await this.orm.call("account.analytic.line", "create", [vals]);
        this.notification.add("Timesheet entry created!", { type: "success" });
        this.state.selected = null;
    }

    onDelete(key) {
        delete this.state.grouped[key];
    }
}

ActivityWatchTimesheet.template = "hr_timesheet.ActivityWatchTimesheet";

registry.category("actions").add("hr_timesheet_activitywatch_action", ActivityWatchTimesheet);
