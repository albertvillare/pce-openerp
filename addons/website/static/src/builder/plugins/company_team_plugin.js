import { Plugin } from "@html_editor/plugin";
import { registry } from "@web/core/registry";
import { isMediaElement } from "@html_editor/utils/dom_info";
import { selectElements } from "@html_editor/utils/dom_traversal";

class CompanyTeamPlugin extends Plugin {
    static id = "companyTeam";
    resources = {
        content_editable_providers: this.getEditableEls.bind(this),
    };

    getEditableEls(rootEl) {
        // To fix db in stable
<<<<<<< aad5cf48ab7b48da57b5feb993cd1c4a4967216c
        const extraContentEditableEls = filteredContentEditableEls.flatMap(
            (filteredContentEditableEl) => [
                ...filteredContentEditableEl.querySelectorAll(".s_company_team .o_not_editable *"),
            ]
        );
        return extraContentEditableEls.filter((el) => isMediaElement(el));
||||||| fbf5d4ca20038084c0edead1cf6206fab4294a85
        const extraContentEditableEls = filteredContentEditableEls.flatMap(
            (filteredContentEditableEl) => [
                ...filteredContentEditableEl.querySelectorAll(".s_company_team .o_not_editable *"),
            ]
        );
        return extraContentEditableEls.filter((el) => isMediaElement(el) || el.tagName === "IMG");
=======
        const contentEditableEls = [...selectElements(rootEl, ".s_company_team .o_not_editable *")];
        return contentEditableEls.filter((el) => isMediaElement(el) || el.tagName === "IMG");
>>>>>>> 0dc7cdb2dedce39cbce3c4bf747c449fd809ba1d
    }
}

registry.category("website-plugins").add(CompanyTeamPlugin.id, CompanyTeamPlugin);
