import { makeRecordFieldLocalId } from "@mail/model/misc";
import { addLocalStorageMigration } from "./local_storage_migration";
import { Settings } from "../settings_model";

addLocalStorageMigration({
    version: 0,
    oldKey: "mail.user_setting.message_sound",
    newKey: makeRecordFieldLocalId(Settings.localId(), "messageSound"),
    onOldValue: ({ newEntry }) => newEntry.set(JSON.stringify({ value: false })),
});

addLocalStorageMigration({
    version: 0,
    oldKey: "mail_user_setting_disable_call_auto_focus",
    newKey: makeRecordFieldLocalId(Settings.localId(), "useCallAutoFocus"),
    onOldValue: ({ newEntry }) => newEntry.set(JSON.stringify({ value: false })),
});

addLocalStorageMigration({
    version: 0,
    oldKey: "mail_user_setting_use_blur",
    newKey: makeRecordFieldLocalId(Settings.localId(), "useBlur"),
    onOldValue: ({ newEntry }) => newEntry.set(JSON.stringify({ value: true })),
});
