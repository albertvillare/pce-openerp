import { Plugin } from "@html_editor/plugin";
import { generateThreadMentionElement } from "@mail/utils/common/format";
import { renderToElement } from "@web/core/utils/render";

export class MentionPlugin extends Plugin {
    static id = "mention";
    static dependencies = ["selection", "history"];
    resources = {
        selectionchange_handlers: this.detectMentions.bind(this),
    };

    setup() {
        super.setup();
        /** @type {import("models").Store} */
        this.store = this.services["mail.store"];
    }

    get MENTION_SELECTORS() {
        return [
            {
                selector: "a.o_channel_redirect",
                checker: (el) => this.isValidChannelMentionElement(el),
                validMentionsHandler: (channelLinks) =>
                    this.handleValidChannelMention(channelLinks),
            },
        ];
    }

    async detectMentions(ev) {
        for (const { selector, checker, validMentionsHandler } of this.MENTION_SELECTORS) {
            const mentionLinks = Array.from(this.editable.querySelectorAll(selector)) || [];
            const validMentionLinks = (
                await Promise.all(
                    mentionLinks.map(async (el) => ({
                        el,
                        isValid: await checker(el),
                    }))
                )
            )
                .filter(({ isValid }) => isValid)
                .map(({ el }) => el);
            validMentionsHandler?.(validMentionLinks);
        }
    }

    async isValidChannelMentionElement(el) {
        if (el.dataset.oeModel !== "discuss.channel") {
            return false;
        }
        const channel = await this.store["discuss.channel"].getOrFetch(Number(el.dataset.oeId));
        if (!channel) {
            return false;
        }
        const validChannelMention = generateThreadMentionElement(channel);
        return (
            validChannelMention.getAttribute("href") === el.getAttribute("href") &&
            [...validChannelMention.classList].every((cls) => el.classList.contains(cls))
        );
    }

    handleValidChannelMention(channelLinks) {
        for (const linkEl of channelLinks.filter(
            (el) => !el.querySelector(".fa-comments-o, .fa-hashtag")
        )) {
            const text = linkEl.textContent.substring(1); // remove '#' prefix
            const icon = linkEl.classList.contains("o_channel_redirect_asThread")
                ? "fa fa-comments-o"
                : "fa fa-hashtag";
            const iconEl = renderToElement("mail.Message.mentionedChannelIcon", { icon });
            linkEl.replaceChildren(iconEl);
            linkEl.insertAdjacentText("beforeend", ` ${text}`);
            this.dependencies.history.addStep();
        }
    }
}
