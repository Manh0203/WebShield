-- WebShield AI v0.3 | PostgreSQL 16 | Import into an empty database

BEGIN;

CREATE TABLE blocked_entities (
	id SERIAL NOT NULL,
	target_type VARCHAR(10) NOT NULL,
	target VARCHAR(100) NOT NULL,
	reason TEXT NOT NULL,
	created_at TIMESTAMP WITH TIME ZONE NOT NULL,
	expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
	created_by VARCHAR(50) NOT NULL,
	PRIMARY KEY (id),
	CONSTRAINT check_block_target_type CHECK (target_type IN ('ip', 'user')),
	CONSTRAINT check_block_expiration CHECK (expires_at > created_at)
);

CREATE INDEX ix_block_target ON blocked_entities (target_type, target);

CREATE INDEX ix_blocked_entities_expires_at ON blocked_entities (expires_at);

CREATE TABLE courses (
	id SERIAL NOT NULL,
	code VARCHAR(20) NOT NULL,
	name VARCHAR(150) NOT NULL,
	credits INTEGER NOT NULL,
	capacity INTEGER NOT NULL,
	registered INTEGER NOT NULL,
	schedule VARCHAR(150) NOT NULL,
	PRIMARY KEY (id),
	CONSTRAINT check_course_credits CHECK (credits > 0),
	CONSTRAINT check_course_capacity CHECK (capacity > 0),
	CONSTRAINT check_course_registered CHECK (registered >= 0 AND registered <= capacity),
	UNIQUE (code)
);

CREATE TABLE risk_activities (
	id SERIAL NOT NULL,
	subject_key VARCHAR(160) NOT NULL,
	activity_type VARCHAR(24) NOT NULL,
	occurred_at TIMESTAMP WITH TIME ZONE NOT NULL,
	value VARCHAR(100),
	PRIMARY KEY (id)
);

CREATE INDEX ix_risk_activity_window ON risk_activities (activity_type, subject_key, occurred_at);

CREATE TABLE risk_challenges (
	subject_key VARCHAR(160) NOT NULL,
	expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
	PRIMARY KEY (subject_key)
);

CREATE INDEX ix_risk_challenges_expires_at ON risk_challenges (expires_at);

CREATE TABLE security_events (
	id SERIAL NOT NULL,
	time TIMESTAMP WITH TIME ZONE NOT NULL,
	ip VARCHAR(45) NOT NULL,
	username VARCHAR(50),
	type VARCHAR(30) NOT NULL,
	method VARCHAR(20),
	protocol VARCHAR(20),
	path TEXT NOT NULL,
	status INTEGER,
	risk_score INTEGER NOT NULL,
	severity VARCHAR(10) NOT NULL,
	action VARCHAR(20) NOT NULL,
	source VARCHAR(20) NOT NULL,
	rule_id VARCHAR(64),
	rule_msg TEXT,
	user_agent TEXT,
	request_id VARCHAR(128),
	reasons JSON NOT NULL,
	recommendation TEXT,
	PRIMARY KEY (id),
	CONSTRAINT check_risk_score CHECK (risk_score BETWEEN 0 AND 100),
	CONSTRAINT check_event_severity CHECK (severity IN ('low', 'medium', 'high')),
	CONSTRAINT check_event_source CHECK (source IN ('gateway', 'backend')),
	CONSTRAINT check_event_type CHECK (type IN ('sqli', 'xss', 'brute_force', 'bot', 'rate_limit', 'other')),
	CONSTRAINT check_event_action CHECK (action IN ('allowed', 'detected', 'delayed', 'challenged', 'blocked'))
);

CREATE INDEX ix_security_events_action ON security_events (action);

CREATE INDEX ix_security_events_ip ON security_events (ip);

CREATE INDEX ix_security_events_request_id ON security_events (request_id);

CREATE INDEX ix_security_events_risk_score ON security_events (risk_score);

CREATE INDEX ix_security_events_time ON security_events (time);

CREATE INDEX ix_security_events_type ON security_events (type);

CREATE INDEX ix_security_events_username ON security_events (username);

CREATE TABLE security_settings (
	id INTEGER NOT NULL,
	rate_limit_per_minute INTEGER NOT NULL,
	risk_threshold_delay INTEGER NOT NULL,
	risk_threshold_challenge INTEGER NOT NULL,
	risk_threshold_block INTEGER NOT NULL,
	mode VARCHAR(20) NOT NULL,
	updated_at TIMESTAMP WITH TIME ZONE NOT NULL,
	PRIMARY KEY (id),
	CONSTRAINT check_rate_limit_positive CHECK (rate_limit_per_minute > 0),
	CONSTRAINT check_delay_range CHECK (risk_threshold_delay BETWEEN 0 AND 100),
	CONSTRAINT check_challenge_range CHECK (risk_threshold_challenge BETWEEN 0 AND 100),
	CONSTRAINT check_block_range CHECK (risk_threshold_block BETWEEN 0 AND 100),
	CONSTRAINT check_policy_mode CHECK (mode IN ('detection_only', 'blocking'))
);

CREATE TABLE users (
	id SERIAL NOT NULL,
	username VARCHAR(50) NOT NULL,
	full_name VARCHAR(100) NOT NULL,
	email VARCHAR(254),
	password_hash VARCHAR(255) NOT NULL,
	role VARCHAR(20) NOT NULL,
	is_active BOOLEAN NOT NULL,
	created_at TIMESTAMP WITH TIME ZONE NOT NULL,
	PRIMARY KEY (id),
	CONSTRAINT check_user_role CHECK (role IN ('admin', 'mod', 'student'))
);

CREATE UNIQUE INDEX ix_users_username ON users (username);

CREATE TABLE alerts (
	id SERIAL NOT NULL,
	user_id INTEGER NOT NULL,
	time TIMESTAMP WITH TIME ZONE NOT NULL,
	severity VARCHAR(10) NOT NULL,
	title VARCHAR(255) NOT NULL,
	detail TEXT NOT NULL,
	recommendation TEXT NOT NULL,
	is_read BOOLEAN NOT NULL,
	PRIMARY KEY (id),
	CONSTRAINT check_alert_severity CHECK (severity IN ('low', 'medium', 'high')),
	FOREIGN KEY(user_id) REFERENCES users (id)
);

CREATE INDEX ix_alerts_time ON alerts (time);

CREATE INDEX ix_alerts_user_id ON alerts (user_id);

CREATE TABLE login_history (
	id SERIAL NOT NULL,
	user_id INTEGER,
	username VARCHAR(50) NOT NULL,
	ip VARCHAR(45) NOT NULL,
	browser VARCHAR(100),
	os VARCHAR(100),
	user_agent VARCHAR(512),
	success BOOLEAN NOT NULL,
	is_new_device BOOLEAN NOT NULL,
	time TIMESTAMP WITH TIME ZONE NOT NULL,
	PRIMARY KEY (id),
	FOREIGN KEY(user_id) REFERENCES users (id)
);

CREATE INDEX ix_login_history_ip ON login_history (ip);

CREATE INDEX ix_login_history_time ON login_history (time);

CREATE INDEX ix_login_history_user_id ON login_history (user_id);

CREATE INDEX ix_login_history_username ON login_history (username);

CREATE TABLE registrations (
	id SERIAL NOT NULL,
	user_id INTEGER NOT NULL,
	course_id INTEGER NOT NULL,
	registered_at TIMESTAMP WITH TIME ZONE NOT NULL,
	PRIMARY KEY (id),
	CONSTRAINT unique_user_course UNIQUE (user_id, course_id),
	FOREIGN KEY(user_id) REFERENCES users (id),
	FOREIGN KEY(course_id) REFERENCES courses (id)
);

CREATE INDEX ix_registrations_course_id ON registrations (course_id);

CREATE TABLE sessions (
	id SERIAL NOT NULL,
	user_id INTEGER NOT NULL,
	ip VARCHAR(45) NOT NULL,
	browser VARCHAR(100),
	os VARCHAR(100),
	user_agent VARCHAR(512),
	created_at TIMESTAMP WITH TIME ZONE NOT NULL,
	last_active TIMESTAMP WITH TIME ZONE NOT NULL,
	expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
	revoked BOOLEAN NOT NULL,
	PRIMARY KEY (id),
	FOREIGN KEY(user_id) REFERENCES users (id)
);

CREATE INDEX ix_sessions_expires_at ON sessions (expires_at);

CREATE INDEX ix_sessions_user_id ON sessions (user_id);

CREATE TABLE waitlist_entries (
	id SERIAL NOT NULL,
	user_id INTEGER NOT NULL,
	course_id INTEGER NOT NULL,
	queued_at TIMESTAMP WITH TIME ZONE NOT NULL,
	PRIMARY KEY (id),
	CONSTRAINT unique_waitlist_user_course UNIQUE (user_id, course_id),
	FOREIGN KEY(user_id) REFERENCES users (id),
	FOREIGN KEY(course_id) REFERENCES courses (id)
);

CREATE INDEX ix_waitlist_entries_course_id ON waitlist_entries (course_id);

CREATE INDEX ix_waitlist_entries_queued_at ON waitlist_entries (queued_at);

CREATE INDEX ix_waitlist_entries_user_id ON waitlist_entries (user_id);

CREATE TABLE alembic_version (version_num VARCHAR(32) PRIMARY KEY);

INSERT INTO alembic_version (version_num) VALUES ('0004_soc_roles');

COMMIT;
