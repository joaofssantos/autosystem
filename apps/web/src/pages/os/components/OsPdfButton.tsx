import { PictureAsPdf } from '@mui/icons-material';
import { Button } from '@mui/material';
import { PDFDownloadLink } from '@react-pdf/renderer';

import type { OsDetalhe } from '../../../services/os.service.js';
import { OsDocument } from '../../../pdf/OsDocument.js';

export function OsPdfButton(props: { os: OsDetalhe }) {
  return (
    <PDFDownloadLink document={<OsDocument os={props.os} />} fileName={`${props.os.numero}.pdf`}>
      <Button startIcon={<PictureAsPdf />} variant="outlined">
        PDF
      </Button>
    </PDFDownloadLink>
  );
}
