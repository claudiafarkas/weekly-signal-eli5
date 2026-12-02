"""Load the publisher list. Later steps live in step_2 through step_5."""

from weekly_signal.ingestion.step_1_load_source_addresses import load_source_addresses

__all__ = ["load_source_addresses"]
