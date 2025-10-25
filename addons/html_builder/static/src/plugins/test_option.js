import { Plugin } from "@html_editor/plugin";
import { registry } from "@web/core/registry";
import { BuilderAction } from "@html_builder/core/builder_action";

class TestOptionPlugin extends Plugin {
    static id = "testOption";
    resources = {
        builder_options: [
            {
                template: "html_builder.TestOption",
                selector: "#wrapwrap",
                editableOnly: false,
                name: "testOption",
            },
        ],
        builder_actions: {
            WaitLongAction,
        },
    };
}

export class WaitLongAction extends BuilderAction {
    static id = "waitLong";

    async apply({ editingElement }) {
        const totalSeconds = 30;
        console.log("[TestOption] WaitLongAction started on:", editingElement);
        for (let i = 1; i <= totalSeconds; i++) {
            // Log every second so we can observe behavior with TimeoutMutex
            console.log(`[TestOption] second ${i}/${totalSeconds}`);
            await new Promise((resolve) => setTimeout(resolve, 1000));
        }
        console.log("[TestOption] WaitLongAction completed 30s");
    }
}

registry.category("builder-plugins").add(TestOptionPlugin.id, TestOptionPlugin);
