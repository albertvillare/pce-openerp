import { makeRecordFieldLocalId } from "@mail/model/misc";
import { DiscussApp } from "./discuss_app_model";
import { DiscussAppCategory } from "@mail/discuss/core/public_web/discuss_app/discuss_app_category_model";
import { addLocalStorageMigration } from "@mail/core/common/local_storage_migration/local_storage_migration";

addLocalStorageMigration({
    version: 0,
    oldKey: "mail.user_setting.no_members_default_open",
    newKey: makeRecordFieldLocalId(DiscussApp.localId(), "isMemberPanelOpenByDefault"),
    onOldValue: ({ newEntry }) => newEntry.set(JSON.stringify({ value: false })),
});

addLocalStorageMigration({
    version: 0,
    oldKey: "mail.user_setting.discuss_sidebar_compact",
    newKey: makeRecordFieldLocalId(DiscussApp.localId(), "isSidebarCompact"),
    onOldValue: ({ newEntry }) => newEntry.set(JSON.stringify({ value: true })),
});

addLocalStorageMigration({
    version: 0,
    oldKey: "mail.user_setting.discuss_last_active_id",
    newKey: makeRecordFieldLocalId(DiscussApp.localId(), "lastActiveId"),
    onOldValue: ({ newEntry, oldValue }) => newEntry.set(JSON.stringify({ value: oldValue })),
});

addLocalStorageMigration({
    version: 0,
    oldKey: "discuss_sidebar_category_folded_channels",
    newKey: makeRecordFieldLocalId(DiscussAppCategory.localId("channels"), "is_open"),
    onOldValue: ({ newEntry }) => newEntry.set(JSON.stringify({ value: false })),
});

addLocalStorageMigration({
    version: 0,
    oldKey: "discuss_sidebar_category_folded_chats",
    newKey: makeRecordFieldLocalId(DiscussAppCategory.localId("chats"), "is_open"),
    onOldValue: ({ newEntry }) => newEntry.set(JSON.stringify({ value: false })),
});
