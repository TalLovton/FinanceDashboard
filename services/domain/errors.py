"""Typed errors for parsing. Bad input raises; it never silently becomes zero."""


class AmountError(ValueError):
    """A money value could not be parsed exactly into integer agorot."""


class DateParseError(ValueError):
    """A date value is invalid or ambiguous."""


class FileImportError(Exception):
    """A whole-file problem (encoding, size, header, sheet...). Stable `code` plus English message."""

    def __init__(self, code: str, message_en: str) -> None:
        super().__init__(f"{code}: {message_en}")
        self.code = code
        self.message_en = message_en


class PlanError(ValueError):
    """A savings-plan value is invalid (negative, too many decimals, or deficit without approval)."""
