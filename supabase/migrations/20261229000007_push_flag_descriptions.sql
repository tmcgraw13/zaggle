-- The reminder hour can now be changed, and the bell keeps working while pushes are paused.
UPDATE public.feature_flags SET description = 'Push a reminder in the morning (each player''s time zone) when today''s challenge is live and they haven''t played.'
WHERE key = 'daily_reminders';
UPDATE public.feature_flags SET description = 'Master switch for every push notification. While off, no phone gets one. The bell still fills up.'
WHERE key = 'push_enabled';
