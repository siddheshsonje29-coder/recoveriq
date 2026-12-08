# RecoverIQ Database Schema (PostgreSQL + Prisma)

Located at `backend/prisma/schema.prisma`. Uses UUID primary keys, `Decimal(14, 2)` for all financial amounts, UTC timestamps, soft-delete timestamps, and transactional payment settlement.

## 32 Normalized Entities
1. `Organization`
2. `Region`
3. `Branch`
4. `Role`
5. `User`
6. `RefreshToken`
7. `AgentProfile`
8. `Customer`
9. `LoanAccount`
10. `EMIInstallment`
11. `RecoveryCase`
12. `CaseAssignment`
13. `RiskAssessment`
14. `RecoveryRecommendation`
15. `CommunicationTemplate`
16. `Communication`
17. `ConsentRecord`
18. `PromiseToPay`
19. `Payment`
20. `FieldVisit`
21. `BorrowerNote`
22. `VoiceCall`
23. `VoiceTranscript`
24. `SentimentAnalysis`
25. `Escalation`
26. `AuditLog`
27. `CompliancePolicy`
28. `ComplianceViolation`
29. `Notification`
30. `ModelVersion`
31. `ModelEvaluation`
32. `ImportBatch`
