import logging
from collections import defaultdict

from odoo import api, fields, models

_logger = logging.getLogger(__name__)


class PdpFlowAggregator(models.AbstractModel):
    _name = "l10n.fr.pdp.flow.aggregator"
    _description = "PDP Flow Aggregator"

    @api.model
    def aggregate_moves(self, moves):
        """Group posted invoices into PDP flows by company/date/currency/type."""
        moves = self._filter_eligible_moves(moves)
        if not moves:
            return self.env["l10n.fr.pdp.flow"].browse([])

        grouped = self._group_moves(moves)
        flow_model = self.env["l10n.fr.pdp.flow"]
        aggregated_flows = flow_model.browse([])
        for key, group_moves in grouped.items():
            (
                company_id,
                reporting_date,
                currency_id,
                document_type,
                transaction_type,
            ) = key
            flow_type = self._select_flow_type(group_moves, transaction_type)
            for batch_index, batch_moves in enumerate(
                self._split_batches(group_moves), start=1,
            ):
                flow = self._get_or_create_flow(
                    flow_model,
                    company_id,
                    reporting_date,
                    currency_id,
                    document_type,
                    flow_type,
                    transaction_type,
                    batch_index,
                )
                flow.move_ids = [(6, 0, batch_moves.ids)]
                flow.batch_index = batch_index
                flow.transaction_type = transaction_type
                _logger.debug(
                    "PDP Flow aggregated: company=%s date=%s currency=%s doc_type=%s "
                    "transaction_type=%s batch=%s moves=%s",
                    company_id,
                    reporting_date,
                    currency_id,
                    document_type,
                    transaction_type,
                    batch_index,
                    batch_moves.ids,
                )
                # TODO: Replace with Annuaire periodicity lookup when available.
                flow.action_build_payload()
                aggregated_flows |= flow
        return aggregated_flows

    @api.model
    def aggregate_from_moves(self, moves):
        """Compatibility wrapper for previous API."""
        return self.aggregate_moves(moves)

    @api.model
    def run_for_company_date(self, company, reporting_date):
        """Cron helper: aggregate flows for a company on a given reporting date."""
        domain = self._get_moves_domain(company, reporting_date)
        moves = self.env["account.move"].search(domain)
        return self.aggregate_moves(moves)

    def _filter_eligible_moves(self, moves):
        """Return the subset of moves that should be reported in Flux 10."""
        return moves.filtered(
            lambda move: move.state == "posted"
            and move.is_sale_document(include_receipts=True)
            and (move.invoice_date or move.date)
            and move._get_l10n_fr_pdp_transaction_type(),
        )

    def _group_moves(self, moves):
        """Group moves by company, reporting date, currency, and document type."""
        grouped = defaultdict(self.env["account.move"].browse)
        for move in moves:
            reporting_date = fields.Date.to_date(move.invoice_date or move.date)
            transaction_type = move._get_l10n_fr_pdp_transaction_type()
            if not transaction_type:
                continue

            key = (
                move.company_id.id,
                reporting_date,
                move.currency_id.id,
                self._get_document_type(move),
                transaction_type,
            )
            grouped[key] = grouped[key] | move
        return grouped

    def _get_document_type(self, move):
        """Return a normalized label to distinguish sales from refunds."""
        return "refund" if move.move_type in ("out_refund", "in_refund") else "sale"

    def _select_flow_type(self, moves, transaction_type):
        """Decide which Flux 10 variant to use for the aggregated moves."""
        # TODO: Replace with UBL/CII selection logic once builder is available.
        return "flux10_en16931"

    def _get_moves_domain(self, company, reporting_date):
        reporting_date = fields.Date.to_date(reporting_date)
        return self.env["account.move"]._get_l10n_fr_pdp_flow_domain(
            company, reporting_date,
        )

    def _split_batches(self, moves):
        """Split recordset into batches if exceeding the allowed size."""
        max_per_flow = self._get_max_moves_per_flow()
        if max_per_flow <= 0 or len(moves) <= max_per_flow:
            return [moves]
        batches = []
        for start in range(0, len(moves), max_per_flow):
            batches.append(moves[start : start + max_per_flow])
        return batches

    def _get_max_moves_per_flow(self):
        """Return the maximum number of invoices allowed per flow."""
        return 200

    def _get_or_create_flow(
        self,
        flow_model,
        company_id,
        reporting_date,
        currency_id,
        document_type,
        flow_type,
        transaction_type,
        batch_index,
    ):
        flow = flow_model.search(
            [
                ("company_id", "=", company_id),
                ("reporting_date", "=", reporting_date),
                ("currency_id", "=", currency_id),
                ("document_type", "=", document_type),
                ("flow_type", "=", flow_type),
                ("transaction_type", "=", transaction_type),
                ("batch_index", "=", batch_index),
            ],
            limit=1,
        )
        values = {
            "reporting_date": reporting_date,
            "currency_id": currency_id,
            "document_type": document_type,
            "flow_type": flow_type,
            "transaction_type": transaction_type,
            "batch_index": batch_index,
        }
        if flow:
            flow.write(values)
        else:
            values["company_id"] = company_id
            flow = flow_model.create(values)
        return flow

    @api.model
    def _cron_generate_daily_flows(self):
        """Cron entry point to aggregate PDP flows for each company."""
        today = fields.Date.context_today(self)
        companies = self.env["res.company"].search(
            [("l10n_fr_pdp_enabled", "=", True)]
        )
        for company in companies:
            # TODO: Filter companies based on PDP configuration when available.
            _logger.info(
                "Running PDP flow aggregation cron for company %s on %s",
                company.id,
                today,
            )
            try:
                self.sudo().with_company(company).run_for_company_date(
                    company, today
                )
            except Exception:
                _logger.exception(
                    "Failed to generate PDP flows for company %s on %s",
                    company.id,
                    today,
                )
