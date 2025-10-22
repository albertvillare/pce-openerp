# Part of Odoo. See LICENSE file for full copyright and licensing details.

from contextlib import nullcontext
from datetime import datetime, timedelta
import logging

from odoo import api, fields, models, tools
from odoo.http import GeoIP, get_session_max_inactivity, request, root, STORED_SESSION_BYTES
from odoo.tools import SQL, unique
from odoo.tools.translate import _
from odoo.tools._vendor.useragents import UserAgent
from .res_users import check_identity

_logger = logging.getLogger(__name__)


class ResDeviceLog(models.Model):
    _name = 'res.device.log'
    _description = 'Device Log'
    _rec_names_search = ['ip_address', 'user_agent']

    # Fields that identify a session
    session_identifier = fields.Char("Session Identifier", required=True, index='btree')
    user_id = fields.Many2one("res.users", required=True, index='btree')
    # Fields that identify a device for a given session (comes from the HTTP request information
    ip_address = fields.Char("IP Address", required=True)
    user_agent = fields.Char("User Agent", required=True)
    # Fields that represent the device's activity
    first_activity = fields.Datetime("First Activity", required=True)
    last_activity = fields.Datetime("Last Activity", required=True, index='btree')
    # Field that determine the "status" of the session/device on disk
    revoked = fields.Boolean("Revoked",
                            help="""If True, the session file corresponding to this device
                                    no longer exists on the filesystem.""")

    _composite_idx = models.Index("(session_identifier, ip_address, user_agent, id) WHERE revoked IS NOT TRUE")
    _revoked_idx = models.Index("(revoked) WHERE revoked IS NOT TRUE")

    @api.model
    def _update_device(self, request):
        """
            Must be called when we want to update the device for the current request.
            Passage through this method must leave a "trace" in the session.

            :param request: Request or WebsocketRequest object
        """
        trace = request.session.update_trace(request)
        if not trace:
            return

        user_id = request.session.uid
        session_identifier = request.session.sid[:STORED_SESSION_BYTES]

        if self.env.cr.readonly:
            self.env.cr.rollback()
            cursor = self.env.registry.cursor(readonly=False)
        else:
            cursor = nullcontext(self.env.cr)
        with cursor as cr:
            cr.execute(SQL("""
                INSERT INTO res_device_log (session_identifier, user_id, ip_address, user_agent, first_activity, last_activity, revoked)
                VALUES (%(session_identifier)s, %(user_id)s, %(ip_address)s, %(user_agent)s, %(first_activity)s, %(last_activity)s, %(revoked)s)
            """,
                session_identifier=session_identifier,
                user_id=user_id,
                ip_address=trace['ip_address'],
                user_agent=trace['user_agent'],
                first_activity=datetime.fromtimestamp(trace['first_activity']),
                last_activity=datetime.fromtimestamp(trace['last_activity']),
                revoked=False,
            ))
        _logger.info("User %d inserts device log (%s)", user_id, session_identifier)

    @api.autovacuum
    def _gc_device_log(self):
        # Keep the last device log
        # (even if the session file no longer exists on the filesystem)
        self.env.cr.execute("""
            DELETE FROM res_device_log log1
            WHERE EXISTS (
                SELECT 1 FROM res_device_log log2
                WHERE
                    log1.session_identifier = log2.session_identifier
                    AND log1.ip_address = log2.ip_address
                    AND log1.user_agent = log2.user_agent
                    AND log1.last_activity < log2.last_activity
            )
        """)
        _logger.info("GC device logs delete %d entries", self.env.cr.rowcount)

    @api.autovacuum
    def __update_revoked(self):
        """
            Set the field ``revoked`` to ``True`` for ``res.device.log``
            for which the session file no longer exists on the filesystem.
        """
        batch_size = 100_000
        offset = 0

        while True:
            candidate_device_log_ids = self.env['res.device.log'].search_fetch(
                [
                    ('revoked', '=', False),
                    ('last_activity', '<', datetime.now() - timedelta(seconds=get_session_max_inactivity(self.env))),
                ],
                ['session_identifier'],
                order='id',
                limit=batch_size,
                offset=offset,
            )
            if not candidate_device_log_ids:
                break
            offset += batch_size
            revoked_session_identifiers = root.session_store.get_missing_session_identifiers(
                set(candidate_device_log_ids.mapped('session_identifier'))
            )
            if not revoked_session_identifiers:
                continue
            to_revoke = candidate_device_log_ids.filtered(
                lambda candidate: candidate.session_identifier in revoked_session_identifiers
            )
            to_revoke.write({'revoked': True})
            self.env.cr.commit()
            offset -= len(to_revoke)


class ResDeviceLine(models.Model):
    _name = 'res.device.line'
    _description = 'Device'
    _auto = False
    _order = 'last_activity desc'

    session_identifier = fields.Char('Session identifier', readonly=True)
    user_id = fields.Many2one('res.users', string='User', readonly=True)
    ip_address = fields.Char('IP Address', readonly=True)
    user_agent = fields.Char('User Agent', readonly=True)
    first_activity = fields.Datetime('First Activity', readonly=True)
    last_activity = fields.Datetime('Last Activity', readonly=True)
    revoked = fields.Boolean('Revoked', readonly=True)

    platform = fields.Char('Platform', compute='_compute_info', readonly=True)
    browser = fields.Char('Browser', compute='_compute_info', readonly=True)
    browser_version = fields.Char('Browser Version', compute='_compute_info', readonly=True)
    browser_language = fields.Char('Browser Language', compute='_compute_info', readonly=True)
    device_type = fields.Char('Type', compute='_compute_info', readonly=True)
    country = fields.Char('Country', compute='_compute_info', readonly=True)
    city = fields.Char('City', compute='_compute_info', readonly=True)

    __user_agent_parser = UserAgent._parser
    __mobile_platform = ('android', 'iphone', 'ipad', 'ipod', 'blackberry', 'windows phone', 'webos')

    def _compute_info(self):
        for device in self:
            device.platform, device.browser, device.browser_version, device.browser_language = self.__user_agent_parser(device.user_agent)
            geoip = GeoIP(device.ip_address)
            device.device_type = 'mobile' if device.platform in self.__mobile_platform else 'computer'
            device.country = geoip.country.name or _("Unknown")
            device.city = geoip.city.name or _("Unknown")

    @property
    def _query(self):
        return """
            SELECT
                MAX(L.id) as id,
                L.session_identifier as session_identifier,
                MIN(L.user_id) as user_id,
                L.ip_address as ip_address,
                L.user_agent as user_agent,
                MIN(L.first_activity) as first_activity,
                MAX(L.last_activity) as last_activity,
                bool_and(L.revoked) as revoked
            FROM
                res_device_log L
            WHERE
                L.revoked IS NOT TRUE
            GROUP BY
                session_identifier,
                ip_address,
                user_agent
        """

    def init(self):
        tools.drop_view_if_exists(self.env.cr, self._table)
        self.env.cr.execute(SQL("""
            CREATE or REPLACE VIEW %s as (%s)
        """,
            SQL.identifier(self._table),
            SQL(self._query),
        ))


class ResDevice(models.Model):
    _name = 'res.device'
    _description = 'Session Device'
    _auto = False
    _order = 'last_activity desc'

    session_identifier = fields.Char('Session identifier')
    user_id = fields.Many2one('res.users', string='User', readonly=True)
    first_activity = fields.Datetime('First Activity', readonly=True)
    last_activity = fields.Datetime('Last Activity', readonly=True)
    revoked = fields.Boolean('Revoked', readonly=True)

    is_current = fields.Boolean('Current', compute='_compute_is_current', readonly=True)

    device_line_ids = fields.One2many('res.device.line', compute='_compute_info', readonly=True)
    user_agent = fields.Char('User Agent', compute='_compute_info', search='_search_user_agent', readonly=True)
    ip_address = fields.Char('IP Address', compute='_compute_info', search='_search_ip_address', readonly=True)
    platform = fields.Char('Platform', compute='_compute_info', readonly=True)
    browser = fields.Char('Browser', compute='_compute_info', readonly=True)
    device_type = fields.Char('Type', compute='_compute_info', readonly=True)
    country = fields.Char('Country', compute='_compute_info', readonly=True)
    city = fields.Char('City', compute='_compute_info', readonly=True)

    def _compute_is_current(self):
        for device in self:
            device.is_current = request and request.session.sid.startswith(device.session_identifier)

    def _compute_info(self):
        device_map = {}
        for session_identifier, device_line_ids in self.env['res.device.line']._read_group(
            domain=[('session_identifier', 'in', self.mapped('session_identifier'))],
            groupby=['session_identifier'],
            aggregates=['id:recordset'],
        ):
            device_map[session_identifier] = device_line_ids.sorted('last_activity', reverse=True)

        for device in self:
            device_line_ids = device_map[device.session_identifier]
            device.device_line_ids = device_line_ids
            last_device_line_id = device_line_ids[0]  # because order is `last_activity desc`
            device.platform = last_device_line_id.platform
            device.browser = last_device_line_id.browser
            device.ip_address = last_device_line_id.ip_address
            device.device_type = last_device_line_id.device_type
            device.city = last_device_line_id.city
            device.country = last_device_line_id.country

    def _compute_display_name(self):
        for device in self:
            device.display_name = f'{device.platform.capitalize()} {device.browser.capitalize()}'

    def _order_field_to_sql(self, alias, field_name, direction, nulls, query):
        if field_name == 'is_current' and request and request.session:
            return SQL("session_identifier = %s DESC", request.session.sid[:STORED_SESSION_BYTES])
        return super()._order_field_to_sql(alias, field_name, direction, nulls, query)

    def _search_user_agent(self, operator, value):
        # Search in all device line and retrieve the session identifiers which used this User Agent
        data = self.env['res.device.line'].search_read([('user_agent', operator, value)], ['session_identifier'])
        session_identifiers = {dl['session_identifier'] for dl in data}
        return [('session_identifier', 'in', session_identifiers)]

    def _search_ip_address(self, operator, value):
        # Search in all device line and retrieve the session identifiers which used this IP address
        data = self.env['res.device.line'].search_read([('ip_address', operator, value)], ['session_identifier'])
        session_identifiers = {dl['session_identifier'] for dl in data}
        return [('session_identifier', 'in', session_identifiers)]

    @property
    def _query(self):
        return """
            SELECT
                MAX(DL.id) as id,
                DL.session_identifier as session_identifier,
                MIN(DL.user_id) as user_id,
                MIN(DL.first_activity) as first_activity,
                MAX(DL.last_activity) as last_activity,
                bool_and(DL.revoked) as revoked
            FROM
                res_device_line DL
            GROUP BY
                session_identifier
        """

    def init(self):
        tools.drop_view_if_exists(self.env.cr, self._table)
        self.env.cr.execute(SQL("""
            CREATE or REPLACE VIEW %s as (%s)
        """,
            SQL.identifier(self._table),
            SQL(self._query),
        ))

    def _revoke(self):
        ResDeviceLog = self.env['res.device.log']
        session_identifiers = list(unique(device.session_identifier for device in self))
        root.session_store.delete_from_identifiers(session_identifiers)
        revoked_devices = ResDeviceLog.sudo().search([
            ('session_identifier', 'in', session_identifiers),
            ('revoked', '=', False),
        ])
        revoked_devices.write({'revoked': True})
        _logger.info("User %d revokes devices (%s)", self.env.uid, ', '.join(session_identifiers))

        must_logout = bool(self.filtered('is_current'))
        if must_logout:
            request.session.logout()

    @check_identity
    def revoke(self):
        return self._revoke()
