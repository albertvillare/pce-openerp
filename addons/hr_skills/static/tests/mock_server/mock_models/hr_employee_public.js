import { hrModels } from "@hr/../tests/hr_test_helpers";
import { mailDataHelpers } from "@mail/../tests/mock_server/mail_mock_server";

export class HrEmployeePublic extends hrModels.HrEmployeePublic {
    _name = "hr.employee.public";

    _get_store_avatar_card_fields() {
        return [
            ...super._get_store_avatar_card_fields(),
            mailDataHelpers.Store.many("employee_skill_ids", ["display_name", "color"]),
        ];
    }
}
