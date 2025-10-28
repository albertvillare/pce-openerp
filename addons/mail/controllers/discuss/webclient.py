# Part of Odoo. See LICENSE file for full copyright and licensing details.

from odoo.http import request
from odoo.addons.mail.controllers.webclient import WebclientController
from odoo.addons.mail.tools.discuss import Store


class DiscussWebclientController(WebclientController):
    @classmethod
    def _process_request_for_all(self, store: Store, name, params):
        super()._process_request_for_all(store, name, params)
        if name == "message_descendants":
            message = request.env["mail.message"].search([("id", "=", params["id"])])
            if not message:
                return
            descendants = request.env["mail.message"].search([("id", "child_of", message.id)], order="id ASC")
            descendants -= message
            store.add(message, Store.Attr("descendants", Store.Many(descendants)))
