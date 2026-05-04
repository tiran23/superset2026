"""GRANT neccecery perms in metadata batabase to MUP USER"""
import os
import psycopg2

def grant_rights(
    dbname: str,
    user: str,
    password: str,
    host: str,
    port: str,
    pmm_username: str
):
    conn = psycopg2.connect(
        dbname=dbname,
        user=user,
        password=password,
        host=host,
        port=port,
    )
    cur = conn.cursor()

    try:
        grant_query = (
            f'GRANT CREATE, USAGE ON SCHEMA extra_meta TO "{pmm_username}";'
            f'GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA extra_meta TO "{pmm_username}";'
            f'GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA extra_meta TO "{pmm_username}";'
            f'ALTER DEFAULT PRIVILEGES IN SCHEMA extra_meta GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO "{pmm_username}";'
            f'ALTER DEFAULT PRIVILEGES IN SCHEMA extra_meta GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO "{pmm_username}";'
            f'GRANT TRUNCATE ON ALL TABLES IN SCHEMA extra_meta TO "{pmm_username}";'
            f'ALTER DEFAULT PRIVILEGES IN SCHEMA extra_meta GRANT TRUNCATE ON TABLES TO "{pmm_username}";'
            f'GRANT CREATE, USAGE ON SCHEMA public TO "{pmm_username}";'
            f'GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO "{pmm_username}";'
            f'GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO "{pmm_username}";'
            f'ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO "{pmm_username}";'
            f'ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO "{pmm_username}";'
            f'GRANT TRUNCATE ON ALL TABLES IN SCHEMA public TO "{pmm_username}";'
            f'ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT TRUNCATE ON TABLES TO "{pmm_username}";'
        )
        cur.execute(grant_query)
        conn.commit()
        print(f"Grants in database {dbname} has been set for user {pmm_username}")
    except Exception as e:
        conn.rollback()
        print("Error:", e)
    finally:
        cur.close()
        conn.close()


dbname = os.environ.get("DATABASE_DB", "superset")
user = os.environ.get("DATABASE_USER", "superset")
password = os.environ.get("DATABASE_PASSWORD", "")
host = os.environ.get("DATABASE_HOST", "db")
port = os.environ.get("DATABASE_PORT", "5432")
pmm_username = os.environ.get("SS_DATABASE_USER", "pmm-user")

grant_rights(
    dbname=dbname,
    user=user,
    password=password,
    host=host,
    port=port,
    pmm_username=pmm_username
)
