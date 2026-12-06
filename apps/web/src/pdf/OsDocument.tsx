import { Document, Page, StyleSheet, Text, View } from '@react-pdf/renderer';

import { NIVEL_TANQUE_ROTULO } from '@oficina/shared';

import type { OsDetalhe, OsGrupoRow, OsItemRow } from '../services/os.service.js';

function toNumber(v: string | number | null | undefined) {
  if (typeof v === 'number') return v;
  if (typeof v === 'string') {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

const styles = StyleSheet.create({
  page: { padding: 24, fontSize: 10, fontFamily: 'Helvetica' },
  header: { marginBottom: 10 },
  title: { fontSize: 16, fontWeight: 700 },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  section: { marginTop: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: '#ddd' },
  groupTitle: { fontSize: 12, fontWeight: 700, marginBottom: 6 },
  tableHead: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: '#eee', paddingBottom: 4, marginBottom: 4 },
  cellDesc: { width: '50%' },
  cell: { width: '12.5%', textAlign: 'right' },
  itemRow: { flexDirection: 'row', paddingVertical: 2 },
  muted: { color: '#666' },
  rejected: { color: '#999', textDecoration: 'line-through' },
});

function groupSubtotal(itens: OsItemRow[]) {
  return itens.reduce((s, i) => s + (i.aprovado ? toNumber(i.total) : 0), 0);
}

function renderGroup(nome: string, itens: OsItemRow[]) {
  const subtotal = groupSubtotal(itens);
  return (
    <View style={styles.section} key={nome}>
      <View style={styles.row}>
        <Text style={styles.groupTitle}>{nome}</Text>
        <Text style={styles.groupTitle}>Subtotal: R$ {subtotal.toFixed(2)}</Text>
      </View>
      <View style={styles.tableHead}>
        <Text style={styles.cellDesc}>Descrição</Text>
        <Text style={styles.cell}>Qtd</Text>
        <Text style={styles.cell}>Unit</Text>
        <Text style={styles.cell}>Desc</Text>
        <Text style={styles.cell}>Total</Text>
      </View>
      {itens.map((i) => (
        <View style={i.aprovado ? styles.itemRow : [styles.itemRow, styles.rejected]} key={i.id}>
          <Text style={styles.cellDesc}>
            {i.descricao} {i.fornecidoPeloCliente ? '(fornecido pelo cliente)' : ''}{' '}
            {i.aprovado ? '' : '(NÃO APROVADO) '}
            <Text style={styles.muted}>[{i.tipo}]</Text>
          </Text>
          <Text style={styles.cell}>{toNumber(i.quantidade).toString()}</Text>
          <Text style={styles.cell}>R$ {toNumber(i.precoUnitario).toFixed(2)}</Text>
          <Text style={styles.cell}>{(toNumber(i.desconto) * 100).toFixed(0)}%</Text>
          <Text style={styles.cell}>R$ {toNumber(i.total).toFixed(2)}</Text>
        </View>
      ))}
    </View>
  );
}

export function OsDocument(props: { os: OsDetalhe }) {
  const os = props.os;
  const grupos = [...os.grupos].sort((a, b) => a.ordem - b.ordem);
  const itens = os.itens;

  const itensSemGrupo = itens.filter((i) => !i.grupoId);
  const byGroup = new Map<string, OsItemRow[]>();
  for (const g of grupos) byGroup.set(g.id, itens.filter((i) => i.grupoId === g.id));

  const totalPecas = toNumber(os.totalPecas);
  const totalMaoObra = toNumber(os.totalMaoObra);
  const total = toNumber(os.total);

  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <Text style={styles.title}>Ordem de Serviço</Text>
          <View style={styles.row}>
            <Text>
              Nº {os.numero} · Status {os.status}
            </Text>
            <Text>{new Date(os.createdAt).toISOString().slice(0, 10)}</Text>
          </View>
          <View style={{ marginTop: 6 }}>
            <Text>
              Cliente: {os.cliente?.nome ?? '—'} · Veículo: {os.veiculo?.marca ?? ''} {os.veiculo?.modelo ?? ''} · Placa:{' '}
              {os.veiculo?.placa ?? '—'}
            </Text>
            <Text>
              KM entrada: {os.kmEntrada} · Previsão: {os.previsaoEntrega ? new Date(os.previsaoEntrega).toISOString().slice(0, 10) : '—'}
            </Text>
            {/* W3-B: bloco de entrada — tanque, tipo e controle interno (a via da oficina; o portal não mostra o controle). */}
            {os.nivelTanque || os.tipoOs || os.controleInterno ? (
              <Text>
                {os.tipoOs ? `Tipo: ${os.tipoOs.nome}` : ''}
                {os.tipoOs && (os.nivelTanque || os.controleInterno) ? ' · ' : ''}
                {os.nivelTanque ? NIVEL_TANQUE_ROTULO[os.nivelTanque] : ''}
                {os.nivelTanque && os.controleInterno ? ' · ' : ''}
                {os.controleInterno ? `Controle interno: ${os.controleInterno}` : ''}
              </Text>
            ) : null}
          </View>
        </View>

        {itensSemGrupo.length ? renderGroup('Itens', itensSemGrupo) : null}
        {grupos.map((g) => renderGroup(g.nome, byGroup.get(g.id) ?? []))}

        <View style={styles.section}>
          <Text style={styles.groupTitle}>Totais</Text>
          <View style={styles.row}>
            <Text>Total peças</Text>
            <Text>R$ {totalPecas.toFixed(2)}</Text>
          </View>
          <View style={styles.row}>
            <Text>Total mão de obra</Text>
            <Text>R$ {totalMaoObra.toFixed(2)}</Text>
          </View>
          <View style={styles.row}>
            <Text>Total geral</Text>
            <Text>R$ {total.toFixed(2)}</Text>
          </View>
        </View>

        {os.observacoes ? (
          <View style={styles.section}>
            <Text style={styles.groupTitle}>Observações</Text>
            <Text>{os.observacoes}</Text>
          </View>
        ) : null}

        <View style={styles.section}>
          <Text style={styles.groupTitle}>Garantia</Text>
          <Text>Serviços conforme condições da oficina. Consulte o termo de garantia.</Text>
        </View>
      </Page>
    </Document>
  );
}

