# AWS SQS & Lambda Deployment Guide (Optional)

ComputeMesh runs **100% locally with Redis + RQ and Docker workers** — no AWS account or credentials are required for the local MVP.

This document describes how to optionally switch the queue adapter to **AWS SQS** and burst tasks to **AWS Lambda** using least-privilege IAM roles.

## Optional Architecture

- **Queue Adapter**: `backend/app/queue/sqs_adapter.py` (`QUEUE_BACKEND=sqs`)
- **Lambda Execution Adapter**: `backend/app/adapters/lambda_adapter.py` (`AWS_LAMBDA_ENABLED=true`)
- **Lambda Handler**: `infra/aws/lambda_handler.py`
- **CloudFormation Template**: `infra/aws/cloudformation.yaml` (creates SQS queue, 14-day DLQ, least-privilege IAM role, and container-based Lambda function)

## Environment Variables

```bash
QUEUE_BACKEND=sqs
AWS_REGION=us-east-1
AWS_SQS_QUEUE_URL=https://sqs.us-east-1.amazonaws.com/<account-id>/computemesh-tasks-dev
AWS_SQS_DLQ_URL=https://sqs.us-east-1.amazonaws.com/<account-id>/computemesh-dlq-dev
AWS_LAMBDA_ENABLED=true
AWS_LAMBDA_FUNCTION_NAME=computemesh-worker-dev
```

Authenticate using standard AWS SDK credential chains (ECS Task Role, EC2 Instance Profile, or AWS SSO). Never hardcode static AWS access keys in `.env` or source code.

## Expected Costs (Low-Traffic Portfolio / Academic Demo)

Estimated monthly AWS cost using `us-east-1` on-demand pricing (Free Tier eligible for new accounts):

| Service | Usage Assumption | Est. Monthly Cost |
| --- | --- | --- |
| AWS SQS + DLQ | ~100,000 requests/mo | **\$0.00** (first 1M free) |
| AWS Lambda (512 MB, 0.2s avg) | 10,000 task invocations/mo | **\$0.00** (free tier covers 1M req / 400k GB-sec) |
| Amazon ECR (worker image) | ~350 MB image storage | ~\$0.04 |
| CloudWatch Logs | Basic retention (7 days) | ~\$0.00–\$0.50 |

> **Warning:** Do **not** deploy NAT Gateways, multi-AZ RDS, or ECS clusters unless explicitly required — those incur recurring hourly charges even when idle.
