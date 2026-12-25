#if WITH_DEV_AUTOMATION_TESTS

#include "Misc/AutomationTest.h"
#include "Camera/CameraComponent.h"
#include "GameFramework/SpringArmComponent.h"
#include "Gameplay/VidaLocaCasinoStation.h"
#include "Gameplay/VidaLocaCharacter.h"
#include "UI/VidaLocaHUD.h"

IMPLEMENT_SIMPLE_AUTOMATION_TEST(
	FVidaLocaThirdPersonTest,
	"VidaLoca.Native.ThirdPersonCameraAndCharacter",
	EAutomationTestFlags::EditorContext | EAutomationTestFlags::ProductFilter)

bool FVidaLocaThirdPersonTest::RunTest(const FString& Parameters)
{
	AVidaLocaCharacter* CDO = GetMutableDefault<AVidaLocaCharacter>();
	TestNotNull(TEXT("Character CDO exists"), CDO);
	TestNotNull(TEXT("Third-person CameraBoom exists"), CDO->CameraBoom.Get());
	TestNotNull(TEXT("Third-person FollowCamera exists"), CDO->FollowCamera.Get());
	TestTrue(TEXT("GTA VI default arm length >= 250 cm"), CDO->DefaultArmLength >= 250.0f);
	TestTrue(TEXT("Aim arm length zooms closer"), CDO->AimArmLength < CDO->DefaultArmLength);
	return true;
}

IMPLEMENT_SIMPLE_AUTOMATION_TEST(
	FVidaLocaDiegeticPhoneTest,
	"VidaLoca.Native.DiegeticSmartphoneMenu",
	EAutomationTestFlags::EditorContext | EAutomationTestFlags::ProductFilter)

bool FVidaLocaDiegeticPhoneTest::RunTest(const FString& Parameters)
{
	AVidaLocaHUD* Hud = NewObject<AVidaLocaHUD>();
	TestNotNull(TEXT("HUD instance created"), Hud);
	TestFalse(TEXT("Smartphone starts closed"), Hud->IsPhoneVisible());

	Hud->TogglePhonePanel();
	TestTrue(TEXT("Smartphone opens on toggle"), Hud->IsPhoneVisible());
	TestEqual(TEXT("Opens on Home 3x3 grid"), Hud->GetPhoneScreen(), EVidaLocaPhoneScreen::Home);

	Hud->SetPhoneScreen(EVidaLocaPhoneScreen::MapGps);
	TestEqual(TEXT("Switches to Map/GPS app"), Hud->GetPhoneScreen(), EVidaLocaPhoneScreen::MapGps);

	Hud->SetPhoneScreen(EVidaLocaPhoneScreen::Settings);
	TestEqual(TEXT("Switches to Settings app"), Hud->GetPhoneScreen(), EVidaLocaPhoneScreen::Settings);

	Hud->TogglePhonePanel();
	TestFalse(TEXT("Smartphone closes cleanly"), Hud->IsPhoneVisible());
	return true;
}

IMPLEMENT_SIMPLE_AUTOMATION_TEST(
	FVidaLocaCasinoStationTest,
	"VidaLoca.Native.CasinoStationArchitecture",
	EAutomationTestFlags::EditorContext | EAutomationTestFlags::ProductFilter)

bool FVidaLocaCasinoStationTest::RunTest(const FString& Parameters)
{
	AVidaLocaCasinoStation* Station = GetMutableDefault<AVidaLocaCasinoStation>();
	TestNotNull(TEXT("Casino station CDO exists"), Station);
	TestNotNull(TEXT("TableCamera exists for seated zoom"), Station->TableCamera.Get());
	TestNotNull(TEXT("InteractionSphere exists for walk-up prompt"), Station->InteractionSphere.Get());
	TestNotNull(TEXT("SeatAnchor exists"), Station->SeatAnchor.Get());
	TestFalse(TEXT("SlotMachine is not a door"), Station->IsDoorStation());
	return true;
}

#endif // WITH_DEV_AUTOMATION_TESTS
