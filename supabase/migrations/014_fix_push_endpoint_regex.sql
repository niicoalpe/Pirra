alter table public.push_subscriptions
  drop constraint if exists push_subscriptions_endpoint_https_chk;

alter table public.push_subscriptions
  add constraint push_subscriptions_endpoint_https_chk
  check (
    char_length(endpoint) between 16 and 2000
    and endpoint ~* '^https://[^\s]+$'
  );
