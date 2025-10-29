import { hrModels } from "@hr/../tests/hr_test_helpers";

export class HrEmployeePublic extends hrModels.HrEmployeePublic {
    _name = "hr.employee.public";

    _get_store_avatar_card_fields() {
        return [...super._get_store_avatar_card_fields(), "leave_date_to"];
    }
}
