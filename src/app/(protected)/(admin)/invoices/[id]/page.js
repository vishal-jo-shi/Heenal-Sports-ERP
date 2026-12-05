import SalesBillPage from '@/components/SalesBillPage';

export default async function LegacyInvoicePage({ params }) {
  const { id } = await params;
  return <SalesBillPage id={id} />;
}
