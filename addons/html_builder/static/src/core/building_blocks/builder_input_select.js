import { Plugin } from "@html_editor/plugin";
import { registry } from "@web/core/registry";
import { BuilderSelect } from "./builder_select";
import { BuilderNumberInput } from "@html_builder/core/building_blocks/builder_number_input";
import { BuilderTextInput } from "@html_builder/core/building_blocks/builder_text_input";

export class BuilderInputSelect extends BuilderSelect {
    static template = "html_builder.BuilderInputSelect";
    static props = {
        ...BuilderSelect.props,
        customInputComponent: { type: String, optional: true },
        min: { type: Number, optional: true },
        max: { type: Number, optional: true },
        select: { type: Boolean, optional: true },
    };

    get customComponent() {
        if (this.props.customInputComponent === "builderNumberInput") {
            return BuilderNumberInput;
        } else {
            return BuilderTextInput;
        }
    }

    get customProps() {
        return {
            min: this.props.min,
            max: this.props.max,
            select: this.props.select,
            onFocus: this.onFocusInput.bind(this),
        };
    }

    onInputKeydown(ev) {
        if (ev.key === "Enter") {
            this.closeDropdown();
        }
    }

    onClick() {
        this.openDropdown();
    }

    openDropdown() {
        this.dropdown.open();
    }

    closeDropdown() {
        this.dropdown.close();
    }

    onFocusInput(ev) {
        if (this.props.select) {
            ev.target.select();
        }
    }
}

class BuilderInputSelectPlugin extends Plugin {
    static id = "BuilderInputSelectPlugin";

    resources = {
        builder_components: {
            BuilderInputSelect,
        },
    };
}

registry.category("builder-plugins").add(BuilderInputSelectPlugin.id, BuilderInputSelectPlugin);
