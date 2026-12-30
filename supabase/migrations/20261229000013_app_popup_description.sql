-- Safari on iPhones shows Apple's own bar, which this flag doesn't control.
UPDATE public.feature_flags
SET description = 'The "get the app" popup on the website, for visitors and players without the app. Closing it hides it for a week. Safari on iPhones always shows Apple''s own bar instead.'
WHERE key = 'app_popup';
