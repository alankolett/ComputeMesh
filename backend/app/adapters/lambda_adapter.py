from __future__ import annotations

import json
import logging
from typing import Any

from app.config import get_settings

logger = logging.getLogger(__name__)


class AWSLambdaAdapter:
    """Optional AWS Lambda execution adapter for burst/offload of approved tasks.

    Disabled by default (AWS_LAMBDA_ENABLED=false). Uses IAM credentials via the
    default boto3 credential chain when enabled.
    """

    def __init__(self, function_name: str | None = None, region: str | None = None, enabled: bool | None = None) -> None:
        settings = get_settings()
        self.function_name = function_name if function_name is not None else settings.aws_lambda_function_name
        self.region = region if region is not None else settings.aws_region
        self.enabled = enabled if enabled is not None else settings.aws_lambda_enabled

    def is_configured(self) -> bool:
        return bool(self.enabled and self.function_name)

    def invoke_task(self, envelope: dict[str, Any], invocation_type: str = "RequestResponse") -> dict[str, Any]:
        if not self.is_configured():
            raise RuntimeError(
                "AWS Lambda adapter is disabled. Set AWS_LAMBDA_ENABLED=true and AWS_LAMBDA_FUNCTION_NAME to enable."
            )
        import boto3

        client = boto3.client("lambda", region_name=self.region)
        response = client.invoke(
            FunctionName=self.function_name,
            InvocationType=invocation_type,
            Payload=json.dumps(envelope).encode("utf-8"),
        )
        raw_payload = response["Payload"].read()
        result = json.loads(raw_payload.decode("utf-8")) if raw_payload else {}
        if response.get("FunctionError"):
            raise RuntimeError(f"AWS Lambda execution failed: {result}")
        return result

    def status(self) -> dict[str, Any]:
        return {
            "enabled": self.enabled,
            "configured": self.is_configured(),
            "function_name": self.function_name or None,
            "region": self.region,
            "mode": "cloud-burst" if self.is_configured() else "disabled (local Docker workers active)",
        }
