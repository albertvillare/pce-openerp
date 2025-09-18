import { Interaction } from "@web/public/interaction";
import { registry } from "@web/core/registry";
import { router } from "@web/core/browser/router";

/**
 * Ensures that the chatter is visible when a message highlight is requested
 * by auto-expanding parent collapses or tabs.
 */
export class ChatterAutoExpand extends Interaction {
    static selector = "#chatterRoot";

    start() {
        const highlightMessageId = router.current.highlight_message_id;
        if (!highlightMessageId) {
            return;
        }
        this.expandCollapsedParent();
        this.activateTabParent();
    }

    expandCollapsedParent() {
        const collapseParent = this.el.closest(".collapse");
        if (collapseParent) {
            const collapseInstance = window.Collapse.getOrCreateInstance(collapseParent);
            collapseInstance?.show();
        }
    }

    activateTabParent() {
        const tabPane = this.el.closest(".tab-pane");
        if (tabPane) {
            const tabId = tabPane.id;
            if (tabId) {
                const tabTrigger = document.querySelector(
                    `[data-bs-target="#${tabId}"], [href="#${tabId}"]`
                );
                if (tabTrigger) {
                    const tabInstance = window.Tab.getOrCreateInstance(tabTrigger);
                    tabInstance?.show();
                }
            }
        }
    }
}

registry.category("public.interactions").add("portal.chatter_auto_expand", ChatterAutoExpand);
