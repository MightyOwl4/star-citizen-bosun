import bosun
from bosun.ledger import db


def test_package_importable():
    assert bosun.__version__


def test_ledger_bootstrap_in_memory():
    conn = db.connect()
    assert db.schema_version(conn) == db.SCHEMA_VERSION
