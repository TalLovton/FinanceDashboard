"""AWS Lambda entry point stub (Mangum). Import-safe; not deployed in v1 local mode (D11)."""
from mangum import Mangum

from services.owner.app import app

handler = Mangum(app, lifespan="off")
