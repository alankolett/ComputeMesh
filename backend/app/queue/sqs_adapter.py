from __future__ import annotations

import json
import logging
from typing import Any

from app.queue.base import QueueAdapter

logger = logging.getLogger(__name__)


class AWSSQSAdapter(QueueAdapter):
    """Optional AWS SQS queue adapter.

    Activated only when QUEUE_BACKEND=sqs and AWS_SQS_QUEUE_URL is configured.
    Uses the standard AWS SDK credential chain (IAM role / instance profile / env).
    No credentials are ever required for the local Redis MVP.
    """

    name = "sqs"

    def __init__(self, queue_url: str, region: str = "us-east-1", dlq_url: str = "") -> None:
        if not queue_url:
            raise ValueError("AWS_SQS_QUEUE_URL is required when QUEUE_BACKEND=sqs")
        import boto3  # Imported lazily so local MVP does not require AWS config

        self.queue_url = queue_url
        self.dlq_url = dlq_url
        self.region = region
        self.client = boto3.client("sqs", region_name=region)

    def enqueue_task(self, envelope: dict[str, Any], delay_seconds: float = 0.0) -> str:
        delay = max(0, min(int(delay_seconds), 900))
        response = self.client.send_message(
            QueueUrl=self.queue_url,
            MessageBody=json.dumps(envelope),
            DelaySeconds=delay,
            MessageAttributes={
                "TaskType": {"DataType": "String", "StringValue": str(envelope.get("task_type", "unknown"))},
                "JobId": {"DataType": "String", "StringValue": str(envelope.get("job_id", ""))},
            },
        )
        return response["MessageId"]

    def cancel_task(self, broker_job_id: str | None) -> None:
        # SQS messages cannot be recalled by MessageId alone without a receipt handle.
        # ComputeMesh prevents stale execution via backend attempt_token idempotency.
        logger.info("SQS task %s marked cancelled; stale worker submissions will be rejected.", broker_job_id)

    def get_stats(self) -> dict[str, Any]:
        try:
            attrs = self.client.get_queue_attributes(
                QueueUrl=self.queue_url,
                AttributeNames=[
                    "ApproximateNumberOfMessages",
                    "ApproximateNumberOfMessagesNotVisible",
                    "ApproximateNumberOfMessagesDelayed",
                ],
            )["Attributes"]
            return {
                "backend": "aws-sqs",
                "connected": True,
                "queue_url": self.queue_url,
                "region": self.region,
                "queued_count": int(attrs.get("ApproximateNumberOfMessages", 0)),
                "in_flight_count": int(attrs.get("ApproximateNumberOfMessagesNotVisible", 0)),
                "delayed_count": int(attrs.get("ApproximateNumberOfMessagesDelayed", 0)),
            }
        except Exception as exc:
            return {
                "backend": "aws-sqs",
                "connected": False,
                "queue_url": self.queue_url,
                "error": str(exc),
            }

    def publish_control(self, worker_name: str, payload: dict[str, Any]) -> None:
        logger.warning(
            "Worker simulation control for %s is a local-cluster feature; ignored on SQS adapter.",
            worker_name,
        )
