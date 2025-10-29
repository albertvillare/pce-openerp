import { isHtmlContentSupported } from "@html_editor/core/selection_plugin";
import {
    cleanQwebExpressionsForCopy,
    cleanQwebExpressionsForSave,
    getQwebVariables,
    handleHistoryMutations,
    normalizeQwebPlaceholders,
} from "@html_editor/others/dynamic_field/utils";
import { isContentEditable } from "@html_editor/utils/dom_info";
import { closestElement } from "@html_editor/utils/dom_traversal";
import { leftPos, rightPos } from "@html_editor/utils/position";
import { withSequence } from "@html_editor/utils/resource";
import { _t } from "@web/core/l10n/translation";

import { FieldSelectorPopover } from "@html_editor/others/dynamic_field/field_selector_popover";
import { DynamicTablePlugin } from "@html_editor/others/dynamic_table/dynamic_table_plugin";
import { QWebTablePlugin } from "@html_editor/others/dynamic_table/qweb_table_plugin";
import { QWebPlugin } from "@html_editor/others/qweb_plugin";
import { Plugin } from "@html_editor/plugin";

const FIELD_TAG_NAME = "SPAN";

const STYLE_QWEB_ATTRS = ["class", "style"]
    .map((attr) => [`t-att-${attr}`, `t-attf-${attr}`])
    .flat();
const STYLE_BUTTON_IDS = [
    "forecolor",
    "backcolor",
    "bold",
    "italic",
    "underline",
    "strikethrough",
    "remove_format",
    "font",
    "font-size",
    "font-family",
    "link",
];

export class DynamicFieldPlugin extends Plugin {
    static id = "dynamicField";
    static dependencies = ["selection", "history", "overlay", "dom", "toolbar", QWebPlugin.id];

    resources = {
        unsplittable_node_predicates: (node) =>
            node.nodeType === Node.ELEMENT_NODE && node.matches(".page, .header, .footer"),
        toolbar_groups: withSequence(9, { id: "dynamic_field" }),
        toolbar_items: [
            {
                id: "editDynamicField",
                groupId: "dynamic_field",
                namespaces: ["compact", "expanded"],
                commandId: "editDynamicField",
            },
        ],
        user_commands: [
            {
                id: "insertField",
                title: _t("Field"),
                description: _t("Insert a field"),
                icon: "fa-database",
                run: this.insertField.bind(this),
                isAvailable: (selection) => isHtmlContentSupported(selection),
            },
            {
                id: "editDynamicField",
                title: _t("Edit field"),
                description: _t("Change the placeholder or the expression for an existing field"),
                icon: "fa-pencil",
                run: this.editField.bind(this),
                isAvailable: () => !!this.getPopoverTarget(true),
            },
        ],
        powerbox_categories: withSequence(1, {
            id: "dynamic_field_tools",
            name: _t("Data"),
        }),
        powerbox_items: [
            withSequence(20, {
                categoryId: "dynamic_field_tools",
                commandId: "insertField",
            }),
        ],
        selectionchange_handlers: withSequence(9, this.onSelectionChanged.bind(this)),
        dynamic_model_change_handlers: this.updateDynamicModel.bind(this),
        toolbar_buttons_disabled_predicates: this.isButtonDisabled.bind(this),
        normalize_handlers: withSequence(11, (node) =>
            normalizeQwebPlaceholders(this.document, node)
        ),
        clipboard_content_processors: withSequence(11, cleanQwebExpressionsForCopy),
        clean_for_save_handlers: withSequence(11, cleanQwebExpressionsForSave),
        handleNewRecords: handleHistoryMutations,
    };

    setup() {
        this.fieldPopover = this.dependencies.overlay.createOverlay(FieldSelectorPopover, {
            hasAutofocus: true,
            editable: this.editable,
            className: "bg-light",
        });

        this.addDomListener(this.editable, "click", this.onClick, true);
        this.resModel = this.config.dynamicResModel;
    }

    isValidTargetForDomListener(ev) {
        return (
            (ev.type === "click" && ev.target && closestElement(ev.target, "[t-field]")) ||
            super.isValidTargetForDomListener(ev)
        );
    }

    onClick(ev) {
        if (ev.detail === 1) {
            this.setFullSelection(ev.srcElement);
        }
    }

    updateDynamicModel(resModel) {
        this.resModel = resModel;
    }

    getPopoverTarget(isEdit) {
        if (isEdit) {
            const elements = this.dependencies.selection
                .getTargetedNodes()
                .filter((n) => n.nodeType === Node.ELEMENT_NODE);

            if (elements.length === 1 && elements[0].hasAttribute("t-field")) {
                // For now, ban expressions that contain a parenthesis
                // That would be a function call (usually sudo)
                // but we are *really* not sure about this.
                if (elements[0].getAttribute("t-field").includes("(")) {
                    return;
                }
                return elements[0];
            }
        } else {
            const { anchorNode } = this.dependencies.selection.getEditableSelection();
            return anchorNode.nodeType === Node.ELEMENT_NODE
                ? anchorNode
                : anchorNode.parentElement;
        }
    }

    async editField() {
        const target = this.getPopoverTarget(true);
        if (!target) {
            return;
        }

        if (this.config.dynamicFieldPreprocess) {
            await this.config.dynamicFieldPreprocess({
                resModel: this.resModel,
                element: target,
            });
        }

        const { qwebVariables, defaultQwebVar } = getQwebVariables(target);

        let initialPath = target.getAttribute("t-field").split(".");
        let initialQwebVar = initialPath[0];
        initialPath = initialPath.slice(1).join(".");

        let resModel = qwebVariables[initialQwebVar]?.model;
        if (!resModel) {
            resModel = this.resModel;
            initialQwebVar = defaultQwebVar;
            initialPath = false;
        }

        const initialLabel =
            target.innerText ||
            target.getAttribute("data-oe-demo") ||
            target.getAttribute("data-oe-expression-readable");

        this.fieldPopover.open({
            target,
            props: {
                resModel,
                path: initialPath,
                label: initialLabel,
                close: () => this.fieldPopover.close(),
                validate: async ({ path, label, fieldInfo }) => {
                    if (path !== initialPath) {
                        const fullPath = this.getFieldPath(target, path);
                        this.setFieldAttributes(target, fullPath, fieldInfo);

                        if (this.config.dynamicFieldPostprocess) {
                            await this.config.dynamicFieldPostprocess({
                                path: fullPath,
                                label,
                                fieldInfo,
                                resModel,
                                element: target,
                            });
                        }
                    }

                    if (label !== initialLabel) {
                        target.setAttribute("data-oe-demo", label);
                        const prevText = target.textContent;
                        this.dependencies.history.applyCustomMutation({
                            apply: () => {
                                target.textContent = "";
                                normalizeQwebPlaceholders(this.document, target);
                                const parentView = target.closest("[ws-view-id]");
                                parentView.classList.add("o_dirty");
                            },
                            revert: () => {
                                target.textContent = prevText;
                            },
                        });
                    }

                    if (path !== initialPath || label !== initialLabel) {
                        this.dependencies.history.addStep();
                    }
                },
            },
        });
    }

    async insertField() {
        const target = this.getPopoverTarget(false);
        this.fieldPopover.open({
            target,
            props: {
                close: () => this.fieldPopover.close(),
                resModel: this.resModel,
                validate: async ({ path, label, fieldInfo }) => {
                    const el = this.document.createElement(FIELD_TAG_NAME);
                    const fullPath = this.getFieldPath(target, path);
                    this.setFieldAttributes(el, fullPath, fieldInfo);
                    el.setAttribute("data-oe-demo", label);
                    el.innerText = label;

                    if (this.config.dynamicFieldPostprocess) {
                        const preserve = this.dependencies.selection.preserveSelection();
                        await this.config.dynamicFieldPostprocess({
                            path: fullPath,
                            label,
                            fieldInfo,
                            resModel: this.resModel,
                            element: el,
                        });
                        preserve.restore();
                    }

                    this.dependencies.dom.insert(el);
                    this.dependencies.history.addStep();
                },
            },
        });
    }

    getFieldPath(element, path) {
        const pathBase = this.config.dynamicFieldPathBase?.(element, this.resModel) ?? "object";
        return `${pathBase}.${path}`;
    }

    setFieldAttributes(tfield, fieldPath, fieldInfo) {
        if (odoo.debug) {
            tfield.setAttribute("title", `${fieldPath}`);
        }

        tfield.setAttribute(
            "data-oe-expression-readable",
            fieldInfo.string || `field: "${fieldPath}"`
        );
        tfield.setAttribute("t-field", fieldPath);
    }

    onSelectionChanged(selectionData) {
        const selection = selectionData.documentSelection;
        if (!selection) {
            return;
        }
        const node = selection.anchorNode;
        const parent = closestElement(node, "[data-oe-expression-readable]");
        if (parent && parent !== node) {
            this.setFullSelection(parent);
        }
    }

    setFullSelection(element) {
        if (
            element.getAttribute("data-oe-expression-readable") &&
            !isContentEditable(element) &&
            this.editable.contains(element)
        ) {
            const [anchorNode, anchorOffset] = leftPos(element);
            const [focusNode, focusOffset] = rightPos(element);
            this.dependencies.selection.setSelection({
                anchorNode,
                anchorOffset,
                focusNode,
                focusOffset,
            });
        }
    }

    isButtonDisabled(button, selection, targetedNodes) {
        return (
            STYLE_BUTTON_IDS.includes(button.id) &&
            targetedNodes.some(
                (el) =>
                    el.nodeType === Node.ELEMENT_NODE &&
                    STYLE_QWEB_ATTRS.some((att) => el.hasAttribute(att))
            )
        );
    }
}

export const DYNAMIC_FIELD_PLUGINS = [
    QWebPlugin,
    QWebTablePlugin,
    DynamicFieldPlugin,
    DynamicTablePlugin,
];
