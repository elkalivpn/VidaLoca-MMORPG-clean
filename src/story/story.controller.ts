import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { MakeStoryChoiceDto } from './dto/story.dto';
import { StoryService } from './story.service';

@Controller('story')
@UseGuards(AuthGuard('jwt'))
export class StoryController {
  constructor(private readonly storyService: StoryService) {}

  @Get('campaign')
  getCampaign() {
    return this.storyService.getCampaignMeta();
  }

  @Get('state')
  async getState(@CurrentUser('id') userId: string) {
    return this.storyService.getState(userId);
  }

  @Post('choose')
  async makeChoice(
    @CurrentUser('id') userId: string,
    @Body() dto: MakeStoryChoiceDto,
  ) {
    return this.storyService.makeChoice(userId, dto);
  }

  @Post('reset')
  async resetCampaign(@CurrentUser('id') userId: string) {
    return this.storyService.resetCampaign(userId);
  }
}
