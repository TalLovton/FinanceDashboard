"""Smoke test: proves the pytest harness and the services package layout work."""


def test_domain_package_imports() -> None:
    import services.domain  # noqa: F401

    assert True
