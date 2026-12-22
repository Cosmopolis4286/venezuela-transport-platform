ALTER TABLE organizations ADD COLUMN brand_logo_key text;
ALTER TABLE organizations ADD COLUMN brand_logo_content_type text;
ALTER TABLE organizations ADD COLUMN brand_logo_updated_at timestamptz;
