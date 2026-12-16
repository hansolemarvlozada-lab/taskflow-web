# TaskFlow V3 cloud migration candidate
Next.js TypeScript API with retained original HTML/CSS/JavaScript interface to preserve appearance and calculations. Supabase Auth, PostgreSQL through server-only pg, private Storage. See DEPLOYMENT_GUIDE.md and TESTING_REPORT.md before use.

Architecture: browser → same-origin Next API → verified Auth identity → explicit workspace/role checks → PostgreSQL transaction. RLS enabled and direct browser table grants revoked; server database connection is privileged, so API authorization is the security boundary. Storage uses server-only service role. No remote operations were performed during conversion.

Schema: users → workspace_members ← workspaces → tasks → task_assignees, task_checklist, task_comments, task_attachments; workspaces → milestones, risks, V3 records and completion events; tasks → dependencies and baselines; checklist → timers. Original string IDs retained, Auth UUID linked separately. Legacy password hashes and reset codes intentionally excluded. See schema.sql for exact columns and constraints.

Metrics: original browser calculations retained: task counts by status, completion percentage = done / total, overdue = unfinished past deadline, risk score = probability × impact, budget remaining = allocations − expenses, time variance uses logged seconds / 60 versus estimated minutes, deadline shift = current minus baseline in days, CPM = longest prerequisite path using inclusive calendar days. No fabricated seed data.
