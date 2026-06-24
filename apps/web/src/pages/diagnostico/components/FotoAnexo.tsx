import { Delete } from '@mui/icons-material';
import { Box, IconButton } from '@mui/material';

export function FotoAnexo(props: { url: string; onRemove: () => void }) {
  return (
    <Box sx={{ position: 'relative' }}>
      <Box
        component="img"
        src={props.url}
        alt="foto"
        sx={{ width: 88, height: 88, objectFit: 'cover', borderRadius: 2, border: (t) => `1px solid ${t.palette.divider}` }}
      />
      <IconButton
        size="small"
        color="error"
        onClick={props.onRemove}
        sx={{ position: 'absolute', top: -10, right: -10, bgcolor: 'background.paper' }}
      >
        <Delete fontSize="small" />
      </IconButton>
    </Box>
  );
}

