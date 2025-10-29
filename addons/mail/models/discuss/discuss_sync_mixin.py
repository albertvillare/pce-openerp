from collections import defaultdict
from odoo import models, api
from odoo.addons.web.models.models import lazymapping
from odoo.addons.mail.tools.discuss import Store


class DiscussSyncMixin(models.AbstractModel):
    _name = "discuss.sync.mixin"
    _description = "Mixin for Discuss Sync"

    @api.model
    def _sync_field_names(self):
        """Return the field names to sync. Override in specific models if needed."""
        return defaultdict(list)

    @api.model
    def _sync_field_handler(self):
        return {}

    def _get_field_name(self, field_description):
        if isinstance(field_description, Store.Attr):
            return field_description.field_name
        return field_description

    def _get_field_value(self, record, field_description):
        """Get the value of a field based on its description."""
        if isinstance(field_description, Store.Attr):
            if field_description.predicate and not field_description.predicate(record):
                return None
            return field_description._get_value(record)
        if isinstance(field_description, Store.Relation):
            return field_description._get_value(record).records
        return record[field_description]

    def _get_vals(self, record):
        """Get the current values of the fields to sync."""
        return {
            subchannel: {
                self._get_field_name(field_description): (
                    self._get_field_value(record, field_description),
                    field_description,
                )
                for field_description in field_descriptions
            }
            for subchannel, field_descriptions in self._sync_field_names().items()
        }

    def _get_bus_channel(self):
        """Get the bus channel for this record. Override in specific models if needed."""
        return self

    def write(self, vals):
        old_vals = {record: self._get_vals(record) for record in self}
        result = super().write(vals)
        for record in self:
            new_subchannel_vals = self._get_vals(record)
            for subchannel, values in new_subchannel_vals.items():
                diff = []
                for field_name, (value, field_description) in values.items():
                    if value != old_vals[record][subchannel][field_name][0]:
                        diff.append(field_description)
                if diff:
                    channels = record._get_bus_channel()
                    stores = lazymapping(lambda channel: Store(bus_channel=channel, bus_subchannel=subchannel))
                    for channel in channels:
                        stores[channel].add(record, diff)
                        for field_name, handler in self._sync_field_handler().items():
                            if field_name is None or field_name in diff:
                                handler(stores[channel], diff)
                    for store in stores.values():
                        store.bus_send()
        return result
