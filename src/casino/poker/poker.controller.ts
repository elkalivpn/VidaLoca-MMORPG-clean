import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { CreatePokerTournamentDto, PokerActionDto } from './dto/poker.dto';
import { PokerService } from './poker.service';

@Controller('casino/poker')
@UseGuards(AuthGuard('jwt'))
export class PokerController {
  constructor(private readonly pokerService: PokerService) {}

  @Get('tables')
  listTables(@Req() req: { user: { id: string } }) {
    return this.pokerService.listTables(req.user.id);
  }

  @Post('tables')
  createTournament(
    @Req() req: { user: { id: string } },
    @Body() dto: CreatePokerTournamentDto,
  ) {
    return this.pokerService.createTournament(req.user.id, dto);
  }

  @Get('leaderboard')
  getLeaderboard() {
    return this.pokerService.getLeaderboard();
  }

  @Get('tables/:id')
  getTournamentState(
    @Req() req: { user: { id: string } },
    @Param('id') id: string,
  ) {
    return this.pokerService.getTournamentState(req.user.id, id);
  }

  @Post('tables/:id/join')
  joinTournament(
    @Req() req: { user: { id: string } },
    @Param('id') id: string,
  ) {
    return this.pokerService.joinTournament(req.user.id, id);
  }

  @Post('tables/:id/fill-bots')
  fillWithHouseBots(
    @Req() req: { user: { id: string } },
    @Param('id') id: string,
  ) {
    return this.pokerService.fillWithHouseBots(req.user.id, id);
  }

  @Post('tables/:id/start')
  startTournament(
    @Req() req: { user: { id: string } },
    @Param('id') id: string,
  ) {
    return this.pokerService.startTournament(req.user.id, id);
  }

  @Post('tables/:id/action')
  submitAction(
    @Req() req: { user: { id: string } },
    @Param('id') id: string,
    @Body() dto: PokerActionDto,
  ) {
    return this.pokerService.submitAction(req.user.id, id, dto);
  }

  @Post('tables/:id/next-hand')
  nextHand(@Req() req: { user: { id: string } }, @Param('id') id: string) {
    return this.pokerService.nextHand(req.user.id, id);
  }

  @Post('tables/:id/leave')
  leaveTournament(
    @Req() req: { user: { id: string } },
    @Param('id') id: string,
  ) {
    return this.pokerService.leaveTournament(req.user.id, id);
  }
}
