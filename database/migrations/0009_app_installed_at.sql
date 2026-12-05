-- Set the first time someone opens the home-screen app (or installs it), so the
-- browser version can suggest "open the app on your phone" instead of asking
-- them to install it again, on any device.
ALTER TABLE users ADD COLUMN IF NOT EXISTS app_installed_at timestamptz;
