import {
  Body,
  Card,
  LoadError,
  PageTitle,
  Screen,
  Subheading,
  useApi,
  userMessage,
} from '@vtp/mobile-core';
import {
  formatPaymentAmount,
  type CashAmount,
  type DriverVehicleAccount,
  type Locale,
} from '@vtp/shared-types';
import { RefreshControl } from 'react-native';
import { useT } from '@/i18n/use-t';
import { useRefreshOnFocus } from '@/lib/use-refresh-on-focus';

const money = (rows: CashAmount[], locale: Locale) =>
  rows.map((r) => formatPaymentAmount(r.amount.replace('-', ''), r.currency, locale)).join(' + ');

/** Where the account of one vehicle stands: what the driver owes the company, or is owed. */
function AccountCard({ account }: { account: DriverVehicleAccount }) {
  const { t, locale } = useT();
  const { rule } = account;
  const owes = account.accumulated.filter((r) => Number(r.amount) < 0);
  const owed = account.accumulated.filter((r) => Number(r.amount) > 0);
  return (
    <Card>
      <Subheading>
        {account.label ?? account.plate} · {account.plate}
      </Subheading>
      <Body muted>{account.organizationName}</Body>
      {owes.length ? (
        <Body>{t.account.youOwe(money(owes, locale))}</Body>
      ) : owed.length ? (
        <Body>{t.account.theyOwe(money(owed, locale))}</Body>
      ) : (
        <Body>{t.account.upToDate}</Body>
      )}
      {account.carried.length ? (
        <Body muted>{t.account.carried(money(account.carried, locale))}</Body>
      ) : null}
      {account.settledThrough ? (
        <Body muted>{t.account.settledThrough(account.settledThrough)}</Body>
      ) : null}
      {account.myAdvances.length ? (
        <>
          <Body muted>{t.account.advances}</Body>
          {account.myAdvances.map((a) => (
            <Body key={a.id} muted>
              {a.givenOn} · {formatPaymentAmount(a.amount, a.currency, locale)}
              {a.note ? ` · ${a.note}` : ''}
            </Body>
          ))}
        </>
      ) : null}
      <Body muted>
        {rule.mode === 'percent'
          ? t.account.ruleFixed(Number(rule.ownerPercent))
          : t.account.ruleQuota(
              formatPaymentAmount(rule.quotaAmount ?? '0', rule.quotaCurrency ?? 'USD', locale),
            )}
      </Body>
    </Card>
  );
}

/**
 * «Mi cuenta con la empresa» (ADR-340): for the vehicles the driver drove in the last month and
 * that have a sharing rule, what they owe after the split and the advances. The company settles
 * it from the day close; the driver only reads.
 */
export default function Account() {
  const { t } = useT();
  const accounts = useApi<DriverVehicleAccount[]>('/me/vehicle-accounts');
  const { reload } = accounts;
  useRefreshOnFocus(async () => {
    await reload();
  });
  return (
    <Screen refreshControl={<RefreshControl refreshing={accounts.loading} onRefresh={reload} />}>
      <PageTitle title={t.account.title} />
      <Body muted>{t.account.intro}</Body>
      {accounts.error ? (
        <LoadError onRetry={accounts.reload} loading={accounts.loading}>
          {userMessage(accounts.error)}
        </LoadError>
      ) : null}
      {(accounts.data ?? []).map((a) => (
        <AccountCard key={a.vehicleId} account={a} />
      ))}
      {accounts.data?.length === 0 && !accounts.loading ? (
        <Body muted>{t.account.none}</Body>
      ) : null}
    </Screen>
  );
}
