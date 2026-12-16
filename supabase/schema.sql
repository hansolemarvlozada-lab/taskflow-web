BEGIN;




CREATE TABLE users (
  id VARCHAR(40) PRIMARY KEY,
  email VARCHAR(190) NOT NULL UNIQUE,
  auth_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  full_name VARCHAR(120) NOT NULL,
  avatar_url VARCHAR(255) NULL,
  system_role VARCHAR(20) NOT NULL DEFAULT 'member',
  status VARCHAR(20) NOT NULL DEFAULT 'active',
  created_at VARCHAR(40) NOT NULL
);

CREATE TABLE workspaces (
  id VARCHAR(40) PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  description TEXT NULL,
  invite_code VARCHAR(12) NOT NULL UNIQUE,
  created_by VARCHAR(40) NULL,
  created_at VARCHAR(40) NOT NULL,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE workspace_members (
  id VARCHAR(40) PRIMARY KEY,
  workspace_id VARCHAR(40) NOT NULL,
  user_id VARCHAR(40) NOT NULL,
  role VARCHAR(20) NOT NULL DEFAULT 'member',
  joined_at VARCHAR(40) NOT NULL,
  UNIQUE (workspace_id, user_id),
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE tasks (
  id VARCHAR(40) PRIMARY KEY,
  workspace_id VARCHAR(40) NOT NULL,
  title VARCHAR(200) NOT NULL,
  description TEXT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'todo',
  priority VARCHAR(10) NOT NULL DEFAULT 'medium',
  assigned_to VARCHAR(40) NULL,
  created_by VARCHAR(40) NULL,
  due_date DATE NULL,
  position INT NOT NULL DEFAULT 0,
  created_at VARCHAR(40) NOT NULL,
  FOREIGN KEY (workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
  FOREIGN KEY (assigned_to) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE task_assignees (
  task_id VARCHAR(40) NOT NULL,
  user_id VARCHAR(40) NOT NULL,
  assigned_by VARCHAR(40) NULL,
  created_at VARCHAR(40) NOT NULL,
  PRIMARY KEY (task_id, user_id),
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (assigned_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE task_checklist (
  id VARCHAR(40) PRIMARY KEY,
  task_id VARCHAR(40) NOT NULL,
  text VARCHAR(255) NOT NULL,
  done SMALLINT NOT NULL DEFAULT 0,
  position INT NOT NULL DEFAULT 0,
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE
);

CREATE TABLE task_comments (
  id VARCHAR(40) PRIMARY KEY,
  task_id VARCHAR(40) NOT NULL,
  user_id VARCHAR(40) NULL,
  text TEXT NOT NULL,
  created_at VARCHAR(40) NOT NULL,
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE activity_logs (
  id VARCHAR(40) PRIMARY KEY,
  workspace_id VARCHAR(40) NULL,
  user_id VARCHAR(40) NULL,
  type VARCHAR(20) NOT NULL,
  message VARCHAR(500) NOT NULL,
  task_id VARCHAR(40) NULL,
  created_at VARCHAR(40) NOT NULL
);

CREATE TABLE notifications (
  id VARCHAR(40) PRIMARY KEY,
  user_id VARCHAR(40) NOT NULL,
  text VARCHAR(500) NOT NULL,
  is_read SMALLINT NOT NULL DEFAULT 0,
  created_at VARCHAR(40) NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);


CREATE TABLE task_attachments (
  id VARCHAR(40) PRIMARY KEY,
  task_id VARCHAR(40) NOT NULL,
  user_id VARCHAR(40) NULL,
  original_name VARCHAR(255) NOT NULL,
  stored_name VARCHAR(100) NOT NULL,
  mime_type VARCHAR(150) NOT NULL,
  file_size BIGINT NOT NULL,
  created_at VARCHAR(40) NOT NULL,
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
);

ALTER TABLE tasks ADD COLUMN IF NOT EXISTS start_date DATE NULL, ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ NULL, ADD COLUMN IF NOT EXISTS approval VARCHAR(20) NOT NULL DEFAULT 'legacy';
ALTER TABLE task_checklist ADD COLUMN IF NOT EXISTS description TEXT NULL, ADD COLUMN IF NOT EXISTS assigned_user VARCHAR(40) NULL, ADD COLUMN IF NOT EXISTS start_date DATE NULL, ADD COLUMN IF NOT EXISTS due_date DATE NULL, ADD COLUMN IF NOT EXISTS estimate_minutes INT NOT NULL DEFAULT 0;
CREATE TABLE tf_milestones (id VARCHAR(40) PRIMARY KEY, workspace_id VARCHAR(40) NOT NULL, title VARCHAR(200) NOT NULL, due_date DATE NOT NULL, done SMALLINT NOT NULL DEFAULT 0, FOREIGN KEY(workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE);
CREATE TABLE tf_risks (id VARCHAR(40) PRIMARY KEY, workspace_id VARCHAR(40) NOT NULL, title VARCHAR(200) NOT NULL, probability INT NOT NULL, impact INT NOT NULL, mitigation TEXT, FOREIGN KEY(workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE);
CREATE TABLE tf_dependencies (task_id VARCHAR(40) NOT NULL, prerequisite_id VARCHAR(40) NOT NULL, PRIMARY KEY(task_id,prerequisite_id), FOREIGN KEY(task_id) REFERENCES tasks(id) ON DELETE CASCADE, FOREIGN KEY(prerequisite_id) REFERENCES tasks(id) ON DELETE CASCADE);
CREATE TABLE tf_timers (id VARCHAR(40) PRIMARY KEY, checklist_id VARCHAR(40) NOT NULL, user_id VARCHAR(40) NOT NULL, started_at TIMESTAMPTZ NULL, seconds INT NOT NULL DEFAULT 0, state VARCHAR(12) NOT NULL DEFAULT 'paused', UNIQUE(checklist_id,user_id), FOREIGN KEY(checklist_id) REFERENCES task_checklist(id) ON DELETE CASCADE, FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE);
CREATE TABLE tf_completion_events (id VARCHAR(40) PRIMARY KEY, task_id VARCHAR(40) NOT NULL, workspace_id VARCHAR(40) NOT NULL, completed_at TIMESTAMPTZ NOT NULL, FOREIGN KEY(task_id) REFERENCES tasks(id) ON DELETE CASCADE, FOREIGN KEY(workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE);










CREATE TABLE tf_v3_records (
 id VARCHAR(40) PRIMARY KEY, workspace_id VARCHAR(40) NOT NULL, kind VARCHAR(24) NOT NULL,
 author_id VARCHAR(40) NULL, payload JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY(workspace_id) REFERENCES workspaces(id) ON DELETE CASCADE,
 FOREIGN KEY(author_id) REFERENCES users(id) ON DELETE SET NULL
);
CREATE TABLE tf_v3_baselines (
 task_id VARCHAR(40) PRIMARY KEY, start_date DATE NULL, due_date DATE NULL, captured_at TIMESTAMPTZ NOT NULL,
 FOREIGN KEY(task_id) REFERENCES tasks(id) ON DELETE CASCADE
);
CREATE TABLE tf_v3_rate (bucket CHAR(64) PRIMARY KEY, attempts INT NOT NULL, window_start TIMESTAMPTZ NOT NULL);
ALTER TABLE tf_risks ADD COLUMN IF NOT EXISTS state VARCHAR(20) NOT NULL DEFAULT 'open';

CREATE INDEX ON task_assignees (user_id);
CREATE INDEX ON activity_logs (workspace_id);
CREATE INDEX ON activity_logs (created_at);
CREATE INDEX ON task_attachments (task_id);
CREATE INDEX ON tf_v3_records (workspace_id,kind);

ALTER TABLE users ADD CHECK(system_role IN ('admin','member')), ADD CHECK(status IN ('active','deactivated'));
ALTER TABLE workspace_members ADD CHECK(role IN ('lead','member'));
ALTER TABLE tasks ADD CHECK(status IN ('todo','in_progress','done')), ADD CHECK(priority IN ('low','medium','high'));
ALTER TABLE tf_risks ADD CHECK(probability BETWEEN 1 AND 5), ADD CHECK(impact BETWEEN 1 AND 5);
CREATE FUNCTION tf_status() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
IF TG_OP='INSERT' OR NEW.status IS DISTINCT FROM OLD.status THEN
 IF NEW.status='done' THEN NEW.completed_at=now(); NEW.approval='pending'; ELSE NEW.completed_at=NULL; IF NEW.approval<>'rejected' THEN NEW.approval='legacy'; END IF; END IF;
END IF; RETURN NEW; END $$;
CREATE TRIGGER tf_status BEFORE INSERT OR UPDATE ON tasks FOR EACH ROW EXECUTE FUNCTION tf_status();
CREATE FUNCTION tf_event() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.status='done' AND (TG_OP='INSERT' OR OLD.status IS DISTINCT FROM NEW.status) THEN INSERT INTO tf_completion_events VALUES(replace(gen_random_uuid()::text,'-',''),NEW.id,NEW.workspace_id,now()); END IF; RETURN NEW; END $$;
CREATE TRIGGER tf_event AFTER INSERT OR UPDATE ON tasks FOR EACH ROW EXECUTE FUNCTION tf_event();

COMMIT;
