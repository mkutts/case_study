import {
  IsEthereumAddress,
  IsNotEmpty,
  IsString,
  Matches,
  ValidateIf,
  IsInt,
  Min,
} from 'class-validator';

export class CreateBridgeTransactionDto {
  @IsString()
  @IsNotEmpty()
  amount!: string;

  @IsEthereumAddress()
  account!: string;

  // Accept ISO string OR milliseconds number (single field)
  @ValidateIf((o) => typeof o.timestamp === 'string')
  @IsString()
  @IsNotEmpty()
  @ValidateIf((o) => typeof o.timestamp === 'number')
  @IsInt()
  @Min(0)
  timestamp!: string | number;

  @IsString()
  @Matches(/^0x([A-Fa-f0-9]{64})$/, {
    message: 'txHash must be a 0x-prefixed 32-byte hash',
  })
  txHash!: string;
}
