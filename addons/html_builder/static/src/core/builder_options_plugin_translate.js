import { Plugin } from "@html_editor/plugin";

export class BuilderOptionsTranslationPlugin extends Plugin {
    static id = "builderOptions";
    static shared = ["deactivateContainers", "getTarget", "updateContainers", "setNextTarget"];
    static dependencies = ["history"];

    resources = {
        step_added_handlers: ({ step, stepCommonAncestor }) => {
            if (step.type === "original") {
                step.extraStepInfos.currentTarget ??= stepCommonAncestor;
            }
        },
        post_undo_handlers: (step) => {
            if (step) {
                this.dispatchTo("reveal_target_handlers", step.extraStepInfos.currentTarget);
            }
        },
        post_redo_handlers: (step) => {
            if (step) {
                const targetEl =
                    step.extraStepInfos.nextTarget ?? step.extraStepInfos.currentTarget;
                if (targetEl) {
                    this.dispatchTo("reveal_target_handlers", targetEl);
                }
            }
        },
    };

    deactivateContainers() {}
    getTarget() {}
    updateContainers() {}
    setNextTarget(targetEl) {
        // Store the next target to activate in the current step.
        this.dependencies.history.setStepExtra("nextTarget", targetEl);
    }
}
