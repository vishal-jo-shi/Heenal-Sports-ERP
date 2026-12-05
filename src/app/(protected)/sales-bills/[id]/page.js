import SalesBillPage from '@/components/SalesBillPage';

export default async function Page({ params }) {
  const { id } = await params;
  return <SalesBillPage id={id} />;
}
