-- Limited-edition characters cost $1 on the web. App prices are set to match
-- in App Store Connect and the Play Console.
ALTER TABLE public.limited_characters ALTER COLUMN price_cents SET DEFAULT 100;
UPDATE public.limited_characters SET price_cents = 100;
