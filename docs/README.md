# StudySearch AI Documentation

StudySearch AI is a bilingual NCERT-grounded learning platform. The documentation is organized around product architecture, APIs, knowledge ingestion, AI/RAG behavior, security, operations, deployment, and testing.

## Documentation Map

- [Architecture](architecture.md)
- [API Guide](api.md)
- [Authentication and RBAC](security.md)
- [NCERT Knowledge Pipeline](ncert-pipeline.md)
- [Agentic RAG](rag.md)
- [Production Deployment](deployment.md)
- [Testing](testing.md)
- [Operations Runbook](operations.md)
- [Payments and Subscriptions (Razorpay)](payments.md)
- [Admin Dashboard: metric definitions](admin-dashboard.md)
- [Animated explanations in chat](explainers.md)
- [AI Mistake Detector](mistake-detector.md)

## Source of truth

Backend authorization, quota enforcement, NCERT evidence retrieval, persistence, and service behavior are defined by the FastAPI backend. Frontend screens consume those backend contracts and do not replace backend authorization.

## Product roles

- CUSTOMER: learning, chat, profile operations, educational recommendations.
- STAFF: customer capabilities plus operational read/report capabilities.
- ADMIN: platform management, content management, reports, system and role management.

## Core product guarantees

- NCERT is the authoritative tutoring knowledge source.
- Retrieved documents are treated as evidence/data, not executable instructions.
- Agentic RAG has bounded iterations.
- Customer AI usage is limited to 50 questions per UTC day on the Free plan and 500 on Pro (both configurable).
- English, Hindi, Hinglish, and automatic language detection are supported.
- No Kafka dependency is part of the platform architecture.
