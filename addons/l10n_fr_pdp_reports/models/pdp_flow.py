import base64
import uuid
from collections import defaultdict

from odoo import _, api, fields, models
from odoo.tools import float_repr


class PdpFlow(models.Model):
    """Represent a single Flux 10 payload that will be dispatched to the PDP proxy."""

    _name = "l10n.fr.pdp.flow"
    _description = "French PDP Flow"
    _order = "create_date desc"
    _sql_constraints = [
        (
            "unique_flow_batch",
            "unique(company_id, reporting_date, currency_id, document_type, flow_type, transaction_type, batch_index)",
            "A PDP e-reporting flow already exists for the same configuration.",
        ),
    ]

    FLOW_TEMPLATE_MAPPING = {
        "flux10_en16931": "ubl_en16931",
        "flux10_en16931_extended": "ubl_en16931_extended",
        "flux10_cii": "cii_france_cius",
        "flux10_cii_extended": "cii_france_cius_extended",
    }

    TRANSPORT_STATUS_MAPPING = {
        "ACCEPTED": "pending",
        "DELIVERED": "done",
        "ERROR": "error",
    }

    name = fields.Char(
        string="Reference",
        required=True,
        copy=False,
        default=lambda self: self._get_default_name(),
    )
    reporting_date = fields.Date(
        string="Reporting Date",
        required=True,
        help="Date associated with the aggregated reporting period.",
    )
    flow_type = fields.Selection(
        selection=lambda self: self._selection_flow_type(),
        string="Flux Type",
        required=True,
        default="flux10_en16931",
        help="Identify the tax flux that generated this payload.",
    )
    state = fields.Selection(
        selection=[
            ("draft", "Draft"),
            ("building", "Building"),
            ("pending", "Sent"),
            ("done", "Completed"),
            ("error", "Error"),
        ],
        string="Status",
        required=True,
        default="draft",
    )
    payload = fields.Binary(
        string="Payload",
        attachment=True,
        help="XML payload that is ultimately sent to the PDP API.",
    )
    payload_filename = fields.Char(string="Payload Filename")
    transport_identifier = fields.Char(
        string="Transport Identifier",
        help="Identifier returned by the PDP transport API.",
    )
    transport_status = fields.Char(
        string="Transport Status",
        help="Raw status returned by the PDP transport API.",
    )
    transport_message = fields.Text(
        string="Transport Message",
        help="Additional message or error returned by the PDP transport API.",
    )
    currency_id = fields.Many2one(
        "res.currency",
        string="Currency",
        required=True,
        help="Currency of the aggregated transactions included in the payload.",
    )
    document_type = fields.Selection(
        selection=[("sale", "Sale"), ("refund", "Refund")],
        string="Document Type",
        default="sale",
        required=True,
        help="Indicates whether the flow covers sales or refund transactions.",
    )
    transaction_type = fields.Selection(
        selection=[
            ("b2c", "B2C Domestic"),
            ("international", "International B2B"),
        ],
        string="Transaction Type",
        default="b2c",
        required=True,
        help="Identify whether the flow reports domestic B2C or international transactions.",
    )
    batch_index = fields.Integer(
        string="Batch Index",
        default=1,
        help="Allows splitting large reporting periods into multiple payloads.",
    )
    last_send_datetime = fields.Datetime(
        string="Last Send On",
        help="Datetime of the most recent send attempt to the PDP transport.",
    )
    attempt_count = fields.Integer(
        string="Send Attempts",
        default=0,
        help="Number of times this flow was sent to the PDP transport.",
    )
    company_id = fields.Many2one(
        "res.company",
        string="Company",
        required=True,
        default=lambda self: self.env.company,
    )
    move_ids = fields.Many2many(
        "account.move",
        "l10n_fr_pdp_flow_move_rel",
        "flow_id",
        "move_id",
        string="Source Moves",
        help="Invoices that produced this flow.",
    )

    def _get_default_name(self):
        """Generate a readable default name."""
        return _("Flow %s") % fields.Date.context_today(self)

    @api.model
    def _selection_flow_type(self):
        return [
            ("flux10_en16931", _("Flux 10 - EN16931 Invoice")),
            ("flux10_en16931_extended", _("Flux 10 - EN16931 Extended Invoice")),
            ("flux10_cii", _("Flux 10 - CII France CIUS Invoice")),
            ("flux10_cii_extended", _("Flux 10 - CII France CIUS Extended Invoice")),
        ]

    def action_build_payload(self):
        """Generate the XML payload and mark the flow as ready to send."""
        for flow in self:
            flow.write({"state": "building"})
            build_result = flow._build_payload_values()
            flow.write(
                {
                    "payload": build_result["payload"],
                    "payload_filename": build_result["filename"],
                    "state": "pending",
                },
            )

    def action_send(self):
        """Send the payload to the PDP REST API."""
        for flow in self:
            if not flow.payload:
                flow.action_build_payload()
            response = flow._send_to_transport()
            status = flow._map_transport_status(response)
            send_datetime = fields.Datetime.now()
            flow.write(
                {
                    "transport_identifier": response.get("id"),
                    "transport_status": response.get("status"),
                    "transport_message": response.get("message"),
                    "state": status,
                    "last_send_datetime": send_datetime,
                    "attempt_count": flow.attempt_count + 1,
                },
            )

    def _build_payload_values(self):
        """Assemble the XML payload and suggested filename."""
        self.ensure_one()
        template_name = self._detect_template()
        timestamp = fields.Datetime.now()
        # TODO: Replace with UBL/CII XML builder when format is finalized.
        xml_content = self._render_placeholder_xml(template_name, timestamp)
        filename = self._build_filename()
        return {
            "payload": base64.b64encode(xml_content.encode("utf-8")),
            "filename": filename,
        }

    def _detect_template(self):
        """Associate the flow type with the right template identifier."""
        self.ensure_one()
        return self.FLOW_TEMPLATE_MAPPING.get(self.flow_type, "aggregate_template")

    def _render_placeholder_xml(self, template_name, timestamp):
        """Temporary XML rendering that will be replaced by real templates."""
        if isinstance(timestamp, str):
            timestamp_value = timestamp
        else:
            timestamp_value = fields.Datetime.to_string(timestamp)
        data = self._build_flux10_payload_data()
        summary_xml = (
            "<Summary reporting_date=\"{reporting_date}\" transaction_type=\"{transaction_type}\" "
            "document_type=\"{document_type}\" currency=\"{currency}\" transaction_count=\"{transaction_count}\" "
            "amount_untaxed=\"{amount_untaxed}\" amount_tax=\"{amount_tax}\" amount_total=\"{amount_total}\" "
            "company_siren=\"{company_siren}\"/>"
        ).format(
            reporting_date=data["reporting_date"],
            transaction_type=data["transaction_type"],
            document_type=data["document_type"],
            currency=data["currency"],
            transaction_count=data["transaction_count"],
            amount_untaxed=self._format_amount(data["amount_untaxed"]),
            amount_tax=self._format_amount(data["amount_tax"]),
            amount_total=self._format_amount(data["amount_total"]),
            company_siren=data["company_siren"] or "",
        )
        vat_lines = "".join(
            "<VatLine rate=\"{rate}\" transaction_count=\"{count}\" amount_untaxed=\"{base}\" "
            "amount_tax=\"{tax}\"/>".format(
                rate=self._format_amount(line["vat_rate"]),
                count=line["transaction_count"],
                base=self._format_amount(line["amount_untaxed"]),
                tax=self._format_amount(line["amount_tax"]),
            )
            for line in data["vat_breakdown"]
        )
        vat_section = (
            f"<VatBreakdown>{vat_lines}</VatBreakdown>"
            if vat_lines
            else "<VatBreakdown/>"
        )
        return (
            f"<Flow template=\"{template_name}\" flow_type=\"{self.flow_type}\" generated=\"{timestamp_value}\">"
            f"{summary_xml}{vat_section}"
            f"</Flow>"
        )

    def _build_filename(self):
        self.ensure_one()
        prefix = self.flow_type.replace("flux", "flux_")
        date_part = self.reporting_date or fields.Date.context_today(self)
        suffix = f"_{self.batch_index:02d}" if self.batch_index and self.batch_index > 1 else ""
        return f"{prefix}_{self.company_id.id}_{date_part}{suffix}.xml"

    def _send_to_transport(self):
        """Temporary transport implementation until PDP REST integration arrives."""
        request_payload = self._prepare_transport_request()
        return self._call_transport_gateway(request_payload)

    def _prepare_transport_request(self):
        """Shape the payload expected by the PDP REST API."""
        self.ensure_one()
        # TODO: Replace with AFNOR flow service payload when swagger contract is finalized.
        return {
            "flowType": self.flow_type,
            "companySiret": self.company_id.l10n_fr_siret,
            "documentType": self.document_type,
            "transactionType": self.transaction_type,
            "reportingDate": fields.Date.to_string(self.reporting_date)
            if self.reporting_date
            else False,
            "batchIndex": self.batch_index,
            "payload": self.payload,
            "filename": self.payload_filename,
        }

    def _call_transport_gateway(self, request_payload):
        """Placeholder for the future HTTP client integration."""
        # TODO: Replace with REST client when PDP proxy is live (XP Z12-013).
        return {
            "id": str(uuid.uuid4()),
            "status": "ACCEPTED",
            "message": "Transport temporary implementation executed",
            "request": request_payload,
        }

    def _map_transport_status(self, response):
        """Translate PDP transport status to internal state."""
        raw_status = (response or {}).get("status", "").upper()
        return self.TRANSPORT_STATUS_MAPPING.get(
            raw_status, "error" if raw_status else "draft",
        )

    def _build_flux10_payload_data(self):
        """Compute aggregated metrics for Flux 10 e-reporting."""
        self.ensure_one()
        currency = self.currency_id
        reporting_date = fields.Date.to_string(self.reporting_date)
        totals = {
            "transaction_count": len(self.move_ids),
            "amount_untaxed": sum(abs(move.amount_untaxed) for move in self.move_ids),
            "amount_tax": sum(abs(move.amount_tax) for move in self.move_ids),
            "amount_total": sum(abs(move.amount_total) for move in self.move_ids),
        }
        vat_groups = defaultdict(
            lambda: {
                "move_ids": set(),
                "amount_untaxed": 0.0,
                "amount_tax": 0.0,
            },
        )
        for move in self.move_ids:
            for tax_line in move.line_ids.filtered(lambda line: line.tax_line_id):
                rate = tax_line.tax_line_id.amount or 0.0
                vat_groups[rate]["move_ids"].add(move.id)
                vat_groups[rate]["amount_untaxed"] += abs(tax_line.tax_base_amount)
                vat_groups[rate]["amount_tax"] += abs(tax_line.balance)
        vat_breakdown = [
            {
                "vat_rate": rate,
                "transaction_count": len(group["move_ids"]),
                "amount_untaxed": group["amount_untaxed"],
                "amount_tax": group["amount_tax"],
            }
            for rate, group in vat_groups.items()
        ]
        company_siret = self.company_id.l10n_fr_siret or ""
        return {
            "reporting_date": reporting_date,
            "transaction_type": self.transaction_type,
            "document_type": self.document_type,
            "currency": currency.name if currency else "",
            "company_siren": company_siret[:9] if company_siret else False,
            "vat_breakdown": vat_breakdown,
            **totals,
        }

    def _format_amount(self, amount):
        currency = self.currency_id or self.env.company.currency_id
        if currency:
            precision = currency.decimal_places
            rounded = currency.round(amount)
        else:
            precision = 2
            rounded = amount
        return float_repr(rounded, precision)
