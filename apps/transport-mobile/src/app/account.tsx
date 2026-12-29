import {
  Banner,
  Body,
  Card,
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
  type SplitRule,
} from '@vtp/shared-types';
import { RefreshControl } from 'react-native';
import { useRefreshOnFocus } from '@/lib/use-refresh-on-focus';

const money = (rows: CashAmount[]) =>
  rows.map((r) => formatPaymentAmount(r.amount.replace('-', ''), r.currency)).join(' + ');

/** «60 % del neto para el dueño» or «Cuota de US$ 15,00 por día»: what was agreed. */
function ruleText(rule: SplitRule): string {
  return rule.mode === 'percent'
    ? `Acuerdo: ${Number(rule.ownerPercent)} % del neto del día para el dueño.`
    : `Acuerdo: cuota de ${formatPaymentAmount(rule.quotaAmount ?? '0', rule.quotaCurrency ?? 'USD')} por día de trabajo para el dueño.`;
}

/** Where the account of one vehicle stands: what the driver owes the company, or is owed. */
function AccountCard({ account }: { account: DriverVehicleAccount }) {
  const owes = account.accumulated.filter((r) => Number(r.amount) < 0);
  const owed = account.accumulated.filter((r) => Number(r.amount) > 0);
  return (
    <Card>
      <Subheading>
        {account.label ?? account.plate} · {account.plate}
      </Subheading>
      <Body muted>{account.organizationName}</Body>
      {owes.length ? (
        <Body>Debes {money(owes)}</Body>
      ) : owed.length ? (
        <Body>La empresa te debe {money(owed)}</Body>
      ) : (
        <Body>Estás al día.</Body>
      )}
      {account.carried.length ? (
        <Body muted>Incluye {money(account.carried)} de días anteriores sin saldar.</Body>
      ) : null}
      {account.settledThrough ? (
        <Body muted>Cuentas saldadas hasta el {account.settledThrough}.</Body>
      ) : null}
      {account.myAdvances.length ? (
        <>
          <Body muted>Vales que te dieron este mes:</Body>
          {account.myAdvances.map((a) => (
            <Body key={a.id} muted>
              {a.givenOn} · {formatPaymentAmount(a.amount, a.currency)}
              {a.note ? ` · ${a.note}` : ''}
            </Body>
          ))}
        </>
      ) : null}
      <Body muted>{ruleText(account.rule)}</Body>
    </Card>
  );
}

/**
 * «Mi cuenta con la empresa» (ADR-340): for the vehicles the driver drove in the last month and
 * that have a sharing rule, what they owe after the split and the advances. The company settles
 * it from the day close; the driver only reads.
 */
export default function Account() {
  const accounts = useApi<DriverVehicleAccount[]>('/me/vehicle-accounts');
  const { reload } = accounts;
  useRefreshOnFocus(async () => {
    await reload();
  });
  return (
    <Screen refreshControl={<RefreshControl refreshing={accounts.loading} onRefresh={reload} />}>
      <PageTitle title="Mi cuenta con la empresa" />
      <Body muted>
        Lo que debes (o te deben) por los carros que manejaste este último mes, después del reparto
        y de los vales que te dieron (los que la empresa anotó a tu nombre aparecen en cada carro).
        La empresa salda las cuentas cuando se ponen al día.
      </Body>
      {accounts.error ? <Banner tone="error">{userMessage(accounts.error)}</Banner> : null}
      {(accounts.data ?? []).map((a) => (
        <AccountCard key={a.vehicleId} account={a} />
      ))}
      {accounts.data?.length === 0 && !accounts.loading ? (
        <Body muted>
          No manejaste carros con reparto acordado este mes. Si tu empresa lo configura, tu cuenta
          aparece aquí.
        </Body>
      ) : null}
    </Screen>
  );
}
