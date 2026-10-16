-- Role chỉ đọc cho AI Agent + thu hồi set_config (spec agent-integration mục 4.1, lớp L3–L5).
-- Chạy SAU migration (view current_sales đã có) và sau khi đã có role ứng dụng. Chạy lại nhiều lần được.
--
-- DBA (production), bằng superuser:
--   psql -v agent_user=profitbrain_agent -v agent_password='...' -v app_user=profitbrain_app -f agent-role.sql
-- Dev/test: DatabaseMigrator nhúng file này và thay ba biến :'...' bằng literal SQL.
--
-- psql không thay biến bên trong $$...$$ nên giá trị được chuyển vào DO block qua biến phiên tạm.
SELECT set_config('profitbrain.agent_user', :'agent_user', false),
       set_config('profitbrain.agent_password', :'agent_password', false),
       set_config('profitbrain.app_user', :'app_user', false);

DO $$
DECLARE
  agent text := current_setting('profitbrain.agent_user');
  app   text := current_setting('profitbrain.app_user');
BEGIN
  EXECUTE format('%s ROLE %I WITH LOGIN NOSUPERUSER NOBYPASSRLS PASSWORD %L',
    CASE WHEN EXISTS (SELECT 1 FROM pg_roles WHERE rolname = agent) THEN 'ALTER' ELSE 'CREATE' END,
    agent, current_setting('profitbrain.agent_password'));
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO %I', current_database(), agent);
  EXECUTE format('GRANT USAGE ON SCHEMA public TO %I', agent);
  EXECUTE format('GRANT SELECT ON current_sales, fact_sales, datasets TO %I', agent);
  -- Bắt buộc: agent dựa vào mặc định này, không tự SET TRANSACTION READ ONLY.
  EXECUTE format('ALTER ROLE %I SET default_transaction_read_only = on', agent);
  EXECUTE format('ALTER ROLE %I SET statement_timeout = %L', agent, '10s');
  EXECUTE format('ALTER ROLE %I SET idle_in_transaction_session_timeout = %L', agent, '15s');
  -- Kể cả khi SQL guard bị vượt qua, agent không tự đổi được app.tenant_id bằng hàm.
  REVOKE EXECUTE ON FUNCTION pg_catalog.set_config(text, text, boolean) FROM PUBLIC;
  EXECUTE format('GRANT EXECUTE ON FUNCTION pg_catalog.set_config(text, text, boolean) TO %I', app);
END $$;

-- Xoá biến phiên chứa mật khẩu.
RESET profitbrain.agent_password;
