import { makeRecordFieldLocalId } from "@mail/model/misc";
import { DiscussAppCategory } from "@mail/discuss/core/public_web/discuss_app/discuss_app_category_model";
import { addLocalStorageMigration } from "@mail/core/common/local_storage_migration/local_storage_migration";

addLocalStorageMigration({
    version: 0,
    oldKey: "discuss_sidebar_category_folded_im_livechat.category_default",
    newKey: makeRecordFieldLocalId(
        DiscussAppCategory.localId("im_livechat.category_default"),
        "is_open"
    ),
    onOldValue: ({ newEntry }) => newEntry.set(JSON.stringify({ value: false })),
    // discuss_sidebar_category_folded_(livechat_custom_id) is not migrated,
    // as we cannot know which local storage entry this maps unless we loop on whole local storage
});
