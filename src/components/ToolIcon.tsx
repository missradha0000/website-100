import {
  Activity,
  AlignJustify,
  AlignLeft,
  ArrowUpDown,
  AtSign,
  Barcode,
  Binary,
  BookOpen,
  Braces,
  Calculator,
  Calendar,
  CalendarRange,
  Camera,
  CaseSensitive,
  Circle,
  Clock,
  Code2,
  Contact,
  Contrast,
  Crop,
  Droplet,
  Eraser,
  EyeOff,
  FileCode,
  FileImage,
  FileOutput,
  FileText,
  Fingerprint,
  FlipHorizontal,
  FlipVertical,
  Gauge,
  Ghost,
  GitCompare,
  Globe,
  Grid2x2,
  HardDrive,
  Hash,
  Image,
  IndianRupee,
  KeyRound,
  Layers,
  LayoutGrid,
  Link,
  ListFilter,
  Lock,
  Mail,
  Maximize2,
  MessageCircle,
  Minimize2,
  Palette,
  PenTool,
  Percent,
  Printer,
  QrCode,
  Receipt,
  RefreshCw,
  Repeat,
  RotateCw,
  Ruler,
  ScanBarcode,
  ScanLine,
  Scissors,
  Search,
  Shapes,
  ShieldCheck,
  ShieldOff,
  Sliders,
  Smartphone,
  Smile,
  Sparkles,
  Stamp,
  Table,
  Tag,
  Trash2,
  TrendingUp,
  Type,
  Undo2,
  Unlock,
  Volume2,
  Wifi,
  Zap,
} from 'lucide-react';

interface ToolIconProps {
  name: string;
  className?: string;
}

export function ToolIcon({ name, className = 'h-4 w-4' }: ToolIconProps) {
  switch (name) {
    case 'type':
      return <Type className={className} />;
    case 'layers':
      return <Layers className={className} />;
    case 'scissors':
      return <Scissors className={className} />;
    case 'zap':
      return <Zap className={className} />;
    case 'image':
      return <Image className={className} />;
    case 'rotate-cw':
      return <RotateCw className={className} />;
    case 'droplet':
      return <Droplet className={className} />;
    case 'hash':
      return <Hash className={className} />;
    case 'align-justify':
      return <AlignJustify className={className} />;
    case 'align-left':
      return <AlignLeft className={className} />;
    case 'pen-tool':
      return <PenTool className={className} />;
    case 'trash-2':
      return <Trash2 className={className} />;
    case 'layout-grid':
      return <LayoutGrid className={className} />;
    case 'file-output':
      return <FileOutput className={className} />;
    case 'file-text':
      return <FileText className={className} />;
    case 'file-image':
      return <FileImage className={className} />;
    case 'file-code':
      return <FileCode className={className} />;
    case 'minimize-2':
      return <Minimize2 className={className} />;
    case 'maximize-2':
      return <Maximize2 className={className} />;
    case 'gauge':
      return <Gauge className={className} />;
    case 'contrast':
      return <Contrast className={className} />;
    case 'table':
      return <Table className={className} />;
    case 'shield-off':
      return <ShieldOff className={className} />;
    case 'shield-check':
      return <ShieldCheck className={className} />;
    case 'sliders':
      return <Sliders className={className} />;
    case 'crop':
      return <Crop className={className} />;
    case 'flip-horizontal':
      return <FlipHorizontal className={className} />;
    case 'flip-vertical':
      return <FlipVertical className={className} />;
    case 'smartphone':
      return <Smartphone className={className} />;
    case 'circle':
      return <Circle className={className} />;
    case 'refresh-cw':
      return <RefreshCw className={className} />;
    case 'shapes':
      return <Shapes className={className} />;
    case 'binary':
      return <Binary className={className} />;
    case 'eye-off':
      return <EyeOff className={className} />;
    case 'sparkles':
      return <Sparkles className={className} />;
    case 'smile':
      return <Smile className={className} />;
    case 'palette':
      return <Palette className={className} />;
    case 'at-sign':
      return <AtSign className={className} />;
    case 'ghost':
      return <Ghost className={className} />;
    case 'repeat':
      return <Repeat className={className} />;
    case 'case-sensitive':
      return <CaseSensitive className={className} />;
    case 'eraser':
      return <Eraser className={className} />;
    case 'list-filter':
      return <ListFilter className={className} />;
    case 'arrow-up-down':
      return <ArrowUpDown className={className} />;
    case 'clock':
      return <Clock className={className} />;
    case 'mail':
      return <Mail className={className} />;
    case 'link':
      return <Link className={className} />;
    case 'git-compare':
      return <GitCompare className={className} />;
    case 'search':
      return <Search className={className} />;
    case 'undo-2':
      return <Undo2 className={className} />;
    case 'qr-code':
      return <QrCode className={className} />;
    case 'wifi':
      return <Wifi className={className} />;
    case 'contact':
      return <Contact className={className} />;
    case 'message-circle':
      return <MessageCircle className={className} />;
    case 'indian-rupee':
      return <IndianRupee className={className} />;
    case 'stamp':
      return <Stamp className={className} />;
    case 'scan-line':
      return <ScanLine className={className} />;
    case 'camera':
      return <Camera className={className} />;
    case 'grid-2x2':
      return <Grid2x2 className={className} />;
    case 'barcode':
      return <Barcode className={className} />;
    case 'tag':
      return <Tag className={className} />;
    case 'book-open':
      return <BookOpen className={className} />;
    case 'scan-barcode':
      return <ScanBarcode className={className} />;
    case 'calculator':
      return <Calculator className={className} />;
    case 'printer':
      return <Printer className={className} />;
    case 'calendar':
      return <Calendar className={className} />;
    case 'calendar-range':
      return <CalendarRange className={className} />;
    case 'percent':
      return <Percent className={className} />;
    case 'receipt':
      return <Receipt className={className} />;
    case 'activity':
      return <Activity className={className} />;
    case 'ruler':
      return <Ruler className={className} />;
    case 'hard-drive':
      return <HardDrive className={className} />;
    case 'key-round':
      return <KeyRound className={className} />;
    case 'fingerprint':
      return <Fingerprint className={className} />;
    case 'braces':
      return <Braces className={className} />;
    case 'code-2':
      return <Code2 className={className} />;
    case 'lock':
      return <Lock className={className} />;
    case 'unlock':
      return <Unlock className={className} />;
    case 'globe':
      return <Globe className={className} />;
    case 'trending-up':
      return <TrendingUp className={className} />;
    case 'volume-2':
      return <Volume2 className={className} />;
    default:
      return <FileText className={className} />;
  }
}
