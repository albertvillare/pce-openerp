import { LocalStorageEntry } from "@mail/model/misc";
import { registry } from "@web/core/registry";

/**
 * The most up-to-date local storage migration version.
 * Used to compare with version saved in local storage and now which migration scripts to apply
 */
export const LOCAL_STORAGE_MIGRATION_VERSION = 1;

const localStorageMigrationRegistry = registry.category("mail.local_storage_migrations");
localStorageMigrationRegistry.add(null, new Map());

/**
 * Register a function to migrate to following version from `version`.
 * Example:
 * - we have versions 0, 1, and 2.
 * - define migration function with 0 is to migrate from 0 to 1
 * - define migration function with 1 is to migrate from 1 to 2
 *
 * Migration are applied in sequence, i.e.:
 * - if version is 2 and local storage data are in version 0, this will apply migration 0 (0 -> 1) and 1 (1 -> 2).
 * - if version is 2 and local storage data are in version 1, this will apply migration 1 (1 -> 2).
 * - if version is 2 and local storage data are in version 2, this will not migrate data.
 *
 * @param {number} version
 * @param {string} oldKey
 * @param {string} newKey
 * @param {Fuction} onOldValue
 */
export function addLocalStorageMigration({ version, oldKey, newKey, onOldValue }) {
    if (version > LOCAL_STORAGE_MIGRATION_VERSION) {
        throw new Error(
            `Cannot register a migration from version "${version}" that doesn't exist. Should be below most recent version "${LOCAL_STORAGE_MIGRATION_VERSION}"`
        );
    }
    /** @type {Map<Number, Function[]>} */
    const map = getLocalStorageMigrationMap();
    if (!map.has(version)) {
        map.set(version, []);
    }
    map.get(version).push({ oldKey, newKey, onOldValue });
}

/**
 * Apply migration functions from `versionNumber` (inclusive).
 * Migration functions are called in increasing order of their version number.
 * Migration functions with lower version number are ignored.
 *
 * @param {Number} versionNumber
 */
export function applyMigrationFrom(versionNumber) {
    const orderedMigrationList = Array.from(getLocalStorageMigrationMap().entries())
        .filter(([v]) => v >= versionNumber)
        .sort(([v1], [v2]) => v1 - v2);
    for (const [, migrationDataList] of orderedMigrationList) {
        for (const { oldKey, newKey, onOldValue } of migrationDataList) {
            migrate(oldKey, newKey, onOldValue);
        }
    }
}

/** @return {Map<Number, Function[]>} */
function getLocalStorageMigrationMap() {
    return localStorageMigrationRegistry.get(null);
}

/**
 * Migrate local storage `oldKey` to `newKey` using `onOldValue` function.
 * Note: Migration is applied only when `oldKey` had a value.
 *
 * @param {string} oldKey old local storage entry name
 * @param {string} newKey new local storage entry name
 * @param {({ newEntry: LocalStorageEntry, oldValue: string }) => void} onOldValue function to migrate
 */
function migrate(oldKey, newKey, onOldValue) {
    const oldEntry = new LocalStorageEntry(oldKey);
    const newEntry = new LocalStorageEntry(newKey);
    const oldValue = oldEntry.get();
    if (oldValue) {
        oldEntry.remove();
        onOldValue({ newEntry, oldValue });
    }
}
