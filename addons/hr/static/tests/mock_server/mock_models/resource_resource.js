import { resourceModels } from "@resource/../tests/resource_test_helpers";
import { mailDataHelpers } from "@mail/../tests/mock_server/mail_mock_server";

export class ResourceResource extends resourceModels.ResourceResource {
    _get_store_avatar_card_fields() {
        return [
            "department_id",
            mailDataHelpers.Store.one(
                "employee_id",
                this.env["employee_id"]._get_store_avatar_card_fields()
            ),
        ];
    }
}
