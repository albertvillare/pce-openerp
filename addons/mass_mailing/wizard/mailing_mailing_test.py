# -*- coding: utf-8 -*-
# Part of Odoo. See LICENSE file for full copyright and licensing details.

from markupsafe import Markup

from odoo import _, api, fields, models
from odoo.tools.misc import file_open


class MailingMailingTest(models.TransientModel):
    _name = 'mailing.mailing.test'
    _description = 'Sample Mail Wizard'
    # allow mailing.mailing.test records to live for 10h (instead of 1h default)
    # used for quality of life in combination with '_default_email_to'
    _transient_max_hours = 10.0

    def _default_email_to(self):
        """ Fetch the last used 'email_to' to populate the email_to value, fallback to user email.
         This enables a user to do quick successive tests without having to type it every time.
         As this is a transient model, it will not always work, but is sufficient as just a default
         value. """
        last = self.env['mailing.mailing.test'].search(
            [('create_uid', '=', self.env.uid)], order='create_date desc', limit=1
        )
        if last and last.partner_ids:
            return last.partner_ids
        return None

    def _get_model_selection(self):
        models = self.env["ir.model"].sudo().search([("transient", "=", False)])
        return [(model.model, model.name) for model in models]

    mass_mailing_id = fields.Many2one('mailing.mailing', string='Mailing', required=True, ondelete='cascade')
    email_from = fields.Char(string="From", related="mass_mailing_id.email_from", readonly=True)
    subject = fields.Char(string="Subject", compute="_compute_subject")
    body_html = fields.Html(string="Preview Body", compute="_compute_body_preview", sanitize="email_outgoing")
    preview_for = fields.Reference(string="Preview for", selection=_get_model_selection, compute="_compute_test_recipient_ref")
    partner_ids = fields.Many2many("res.partner", string="To", default=_default_email_to)

    @api.depends("preview_for")
    def _compute_subject(self):
        for record in self:
            mailing = record.mass_mailing_id
            record.subject = mailing._render_field("subject", record.preview_for.ids, compute_lang=False)[record.preview_for.id]

    @api.depends("mass_mailing_id.mailing_model_real")
    def _compute_test_recipient_ref(self):
        for record in self:
            model = record.mass_mailing_id.mailing_model_real
            res = self.env[model].search([], limit=1)
            record.preview_for = f"{model},{res.id}" if res else False

    @api.depends("preview_for")
    def _compute_body_preview(self):
        with file_open("mass_mailing/static/src/scss/mass_mailing_mail.scss", "r") as file:
            styles = file.read()
        for record in self:
            mailing = record.mass_mailing_id
            body_html = mailing._render_field("body_html", record.preview_for.ids, compute_lang=False, options={"preserve_comments": True})[record.preview_for.id]
            record.body_html = self.env["ir.qweb"]._render("mass_mailing.mass_mailing_mail_layout", {
                "body": body_html,
                "mailing_style": Markup("<style>%s</style>") % styles,
            }, minimal_qcontext=True)

    def action_open_test_email_dialog(self):
        self.ensure_one()
        ctx = dict(self.env.context, dialog_size="medium")
        return {
            "name": _("To which address should we send a test email?"),
            "type": "ir.actions.act_window",
            "res_model": "mailing.mailing.test",
            "view_id": self.env.ref("mass_mailing.mass_mailing_test_email_view_form").id,
            "view_mode": "form",
            "target": "new",
            "context": ctx,
        }

    def send_mail_test(self):
        self.ensure_one()
        ctx = dict(self.env.context)
        ctx.pop('default_state', None)
        self = self.with_context(ctx)

        mails_sudo = self.env['mail.mail'].sudo()
        mailing = self.mass_mailing_id
        record = self.env[mailing.mailing_model_real].search([], limit=1)

        # If there is atleast 1 record for the model used in this mailing, then we use this one to render the template
        # Downside: Qweb syntax is only tested when there is atleast one record of the mailing's model
        if record:
            # Returns a proper error if there is a syntax error with Qweb
            # do not force lang, will simply use user context
            body = mailing._render_field('body_html', record.ids, compute_lang=False, options={'preserve_comments': True})[record.id]
            preview = mailing._render_field('preview', record.ids, compute_lang=False)[record.id]
            full_body = mailing._prepend_preview(Markup(body), preview)
            subject = mailing._render_field('subject', record.ids, compute_lang=False)[record.id]
        else:
            full_body = mailing._prepend_preview(mailing.body_html, mailing.preview)
            subject = mailing.subject
        subject = _('[TEST] %(mailing_subject)s', mailing_subject=subject)

        # Convert links in absolute URLs before the application of the shortener
        full_body = self.env['mail.render.mixin']._replace_local_links(full_body)

        with file_open("mass_mailing/static/src/scss/mass_mailing_mail.scss", "r") as fd:
            styles = fd.read()
        for partner in self.partner_ids:
            mail_values = {
                'email_from': mailing.email_from,
                'reply_to': mailing.reply_to,
                'email_to': partner.email,
                'subject': subject,
                'body_html': self.env['ir.qweb']._render('mass_mailing.mass_mailing_mail_layout', {
                    'body': full_body,
                    'mailing_style': Markup(f'<style>{styles}</style>'),
                }, minimal_qcontext=True),
                'is_notification': True,
                'mailing_id': mailing.id,
                'attachment_ids': [(4, attachment.id) for attachment in mailing.attachment_ids],
                'auto_delete': False,  # they are manually deleted after notifying the document
                'mail_server_id': mailing.mail_server_id.id,
                'model': 'res.users',
                'res_id': self.env.user.id,
            }
            mail = self.env['mail.mail'].sudo().create(mail_values)
            mails_sudo |= mail
        mails_sudo.with_context({'mailing_test_mail': True}).send()

        notification_messages = []
        has_sent = False

        for mail_sudo in mails_sudo:
            if mail_sudo.state == 'sent':
                has_sent = True
                notification_messages.append(
                    _('Test mailing successfully sent to %s', mail_sudo.email_to))
            elif mail_sudo.state == 'exception':
                notification_messages.append(
                    _('Test mailing could not be sent to %s:', mail_sudo.email_to) +
                    (Markup("<br/>") + mail_sudo.failure_reason)
                )

        # manually delete the emails since we passed 'auto_delete: False'
        mails_sudo.unlink()

        if notification_messages:
            self.mass_mailing_id._message_log(body=Markup('<ul>%s</ul>') % Markup().join(
                [Markup('<li>%s</li>') % notification_message for notification_message in notification_messages]
            ))

        if has_sent:
            return {
                "type": "ir.actions.client",
                "tag": "display_notification",
                "params": {
                    "message": _("Test mailing successfully sent"),
                    "type": "success",
                    "next": {"type": "ir.actions.act_window_close"},
                },
            }

        return True
