import { PageTitle } from '@/components/layout/page-header';
import { AccountTabs } from '@/components/portal/account-tabs';

export default function AccountLayout({ children }: LayoutProps<'/portal/account'>) {
  return (
    <>
      <PageTitle>Mi cuenta</PageTitle>
      <AccountTabs />
      {children}
    </>
  );
}
