from odoo import fields, models
from odoo.addons.mail.tools.discuss import Store
from odoo.orm.commands import Command

class MailCustomMessageSubtype(models.TransientModel):
    _name = 'mail.custom.message.subtype'
    _description = 'Custom Message Subtype'

    model = fields.Char()
    name = fields.Char(string='Name', required=True)
    field_tracked = fields.Char(string='Tracked Field', required=True)
    value_update = fields.Char()
    domain = fields.Text()
    default = fields.Boolean(string='Default Notification', default=True)

    def create_subtype_with_options(self):
        """ Save custom message subtype and return its ID. """
        subtype = self.env['mail.message.subtype'].create({
            'name': self.name,
            "description": self.name,
            'default': self.default,
            'field_tracked': self.field_tracked,
            'value_update': self.value_update,
            'domain': self.domain,
            "user_ids": [Command.link(self.env.user.id)],
        })
        return {
            'type': 'ir.actions.act_window_close',
            "infos": {
                "store_data": Store().add(subtype, ["name", "field_tracked"]).get_result(),
                "subtype_id": subtype.id,
            }
        }
