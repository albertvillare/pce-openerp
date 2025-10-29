import { patch } from "@web/core/utils/patch";
import { ResUsers } from "@mail/core/common/res_users_model";

patch(ResUsers.prototype, {
    setup() {
        super.setup(...arguments);
        this.is_livechat_manager = false;
    },
});
