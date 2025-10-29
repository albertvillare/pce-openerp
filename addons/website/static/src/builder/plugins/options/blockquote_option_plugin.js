import { Plugin } from "@html_editor/plugin";
import { registry } from "@web/core/registry";
import { BLOCKQUOTE_PARENT_HANDLERS, SPECIAL_BLOCKQUOTE_SELECTOR } from "@website/builder/plugins/options/utils";
import { BlockquoteOption } from "@website/builder/plugins/options/blockquote_option";
import { WebsiteBackgroundOption } from "@website/builder/plugins/options/background_option";
import { withSequence } from "@html_editor/utils/resource";
import { SNIPPET_SPECIFIC_BEFORE } from "@html_builder/utils/option_sequence";

class BlockquoteOptionPlugin extends Plugin {
    static id = "blockquoteOption";
    blockquoteSelector = ".s_blockquote";
    blockquoteExclude = SPECIAL_BLOCKQUOTE_SELECTOR;
    blockquoteDisableWidthApplyTo = ":scope > .s_blockquote";
    resources = {
        mark_color_level_selector_params: [
            { selector: this.blockquoteSelector, exclude: this.blockquoteExclude },
            { selector: BLOCKQUOTE_PARENT_HANDLERS, applyTo: this.blockquoteDisableWidthApplyTo },
        ],
        builder_options: [
            {
                OptionComponent: BlockquoteOption,
                selector: this.blockquoteSelector,
                exclude: this.blockquoteExclude,
            },
            {
                OptionComponent: BlockquoteOption,
                selector: BLOCKQUOTE_PARENT_HANDLERS,
                applyTo: this.blockquoteDisableWidthApplyTo,
                props: {
                    disableWidth: true,
                },
            },
            withSequence(SNIPPET_SPECIFIC_BEFORE, {
                OptionComponent: WebsiteBackgroundOption,
                selector: BLOCKQUOTE_PARENT_HANDLERS,
                applyTo: this.blockquoteDisableWidthApplyTo,
                props: {
                    withColors: true,
                    withImages: true,
                    withShapes: true,
                    withColorCombinations: true,
                },
            }),
        ],
    };
}
// TODO: as in master, the position of a background image does not work
// correctly.
registry.category("website-plugins").add(BlockquoteOptionPlugin.id, BlockquoteOptionPlugin);
