import { registry } from "@web/core/registry";
import { LocalStorageEntry } from "@mail/model/misc";
import { applyMigrationFrom, LOCAL_STORAGE_MIGRATION_VERSION } from "./local_storage_migration";

export const localStorageMigration = {
    dependencies: [],
    start() {
        const localStorageVersionEntry = new LocalStorageEntry(
            "mail.local_storage_migration.version"
        );
        const inLocalStorageVersionRaw = localStorageVersionEntry.get();
        localStorageVersionEntry.set(JSON.stringify({ value: LOCAL_STORAGE_MIGRATION_VERSION }));
        const inLocalStorageVersion = inLocalStorageVersionRaw
            ? JSON.parse(inLocalStorageVersionRaw)
            : 0;
        applyMigrationFrom(inLocalStorageVersion);
    },
};

registry.category("services").add("mail.local_storage_migration", localStorageMigration);
